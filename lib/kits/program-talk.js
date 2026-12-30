// kits/program-talk.js: the Talk tab of a program (window.ProgramTalk): the
// conversation on its charter as threads, the composer, the log of runs, and the
// prompts it copies for a session. The view reads the notes (notesOf), which its
// tab's count and the side panel draw as well; kits/notes.js is the store.
//
// A part of the Program view (alpineComponents/program.js, PROGRAM_PARTS, which
// says when it opens): its members become the view's own, so `this` is the view.

// <agent-prompts from lib/kits/agent-prompts-strings.csv>
const wording = (key, blanks) => ({
  talk_invite: "Read the talk page of the {program} program and reply where a reply is due.",
  talk_invite_charter: "Charter: {charter}. Read it first, then each thread with `python3 note.py show {charter}` (skills/notes).",
  talk_invite_none_open: "Every thread has a reply; read the newest ones for anything left open.",
  talk_invite_reply: "Reply with `python3 note.py reply <id> \"<text>\" --author invited:claude:<short>` where you can add a fact from the repositories, a correction, or a question whose answer would settle the thread. Pass over notes you would only agree with.",
  talk_invite_end: "End with a list of the threads you answered and the ones you passed over, each with a reason.",
  talk_inquiry: "/portable:inquiries open an inquiry with program: {name} from the talk thread {thread} on the {program} program's charter ({charter}). The thread opens: \"{opening}\". Read it with `python3 note.py show note:{thread}` and link the note in the inquiry.",
})[key].replace(/\{(\w+)\}/g, (_, name) => blanks[name]);
// </agent-prompts>

window.ProgramTalk = {
  seats() {
    // The composer for a new topic or a reply: a new topic may name a section
    // of the charter, which becomes its locator's #fragment.
    const composer = kind => `
                    <form @submit.prevent="post(p)" class="${kind === 'reply' ? 'mx-3 mt-2' : ''} flex flex-col gap-2 rounded-box border border-base-300 p-2" data-talk-compose="${kind}">
                      ${kind === 'new' ? `<select x-model="compose.section" class="select select-sm w-full sm:w-auto" aria-label="Section" data-talk-compose-section>
                          <option value="">Whole charter</option>
                          <template x-for="sec in charterOf(p).sections" :key="sec.slug"><option :value="sec.slug" x-text="'§ ' + sec.label"></option></template>
                        </select>` : ''}
                      <textarea x-model="compose.text" x-init="$el.focus()" rows="3" class="textarea w-full text-base" data-talk-compose-text
                                :placeholder="'${kind === 'reply' ? 'A reply' : 'A note on the charter'}'"></textarea>
                      <p x-show="compose.err" class="text-sm text-error break-all" x-text="compose.err"></p>
                      <div class="flex items-center gap-2">
                        <button type="submit" class="btn btn-sm btn-primary cursor-pointer" :disabled="!!(!compose.text.trim() || compose.busy)" data-talk-post>
                          <span x-show="compose.busy" class="loading loading-spinner loading-xs"></span>Post</button>
                        <button type="button" @click="compose.open = ''" class="btn btn-sm btn-ghost cursor-pointer">Cancel</button>
                      </div>
                    </form>`;
    return {
      talk: `
                <!-- Talk: the standing conversation on the charter. A note on the
                     charter or a section of it heads a thread, its replies
                     beneath; a run note (isRunNote) goes to Log instead.
                     Posting goes through kits/notes.js, whose append re-reads
                     and re-appends on a write race. Invite and Make a task
                     copy a prompt for a session; nothing is sent from here. -->
                <section x-show="tabOf(p) === 'talk' && hasToken() && p.charter" role="tabpanel" class="flex flex-col gap-3 min-w-0 pb-8" data-program-talk>
                  <div class="flex flex-wrap items-center gap-2">
                    <div role="tablist" aria-label="Talk or log" class="inline-flex items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5">
                      <template x-for="s in [['talk', 'Talk', 'ph-chats-circle'], ['log', 'Log', 'ph-clock-counter-clockwise']]" :key="s[0]">
                        <button type="button" role="tab" @click="talkSub = s[0]" :aria-selected="talkSub === s[0]" :data-talk-sub="s[0]"
                                class="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium transition-colors cursor-pointer"
                                :class="talkSub === s[0] ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                          <i class="ph text-base" :class="s[2]"></i><span x-text="s[1]"></span>
                          <span class="tabular-nums text-xs opacity-60" x-text="s[0] === 'talk' ? notesOf(p).rows.length : notesOf(p).runs.length"></span></button>
                      </template>
                    </div>
                    <template x-if="talkSub === 'talk'">
                      <div class="flex items-center gap-2 ml-auto">
                        <button type="button" @click="invite(p)" class="btn btn-sm btn-ghost cursor-pointer" data-talk-invite
                                :disabled="notesOf(p).state !== 'ok'"><i class="ph text-base" :class="copied === 'invite' ? 'ph-check' : 'ph-copy'"></i>Copy invite</button>
                        <button type="button" @click="openCompose('new')" class="btn btn-sm btn-primary cursor-pointer" data-talk-new><i class="ph ph-plus text-base"></i>New topic</button>
                      </div>
                    </template>
                  </div>
                  <p x-show="notesOf(p).state === 'loading'" class="text-base text-base-content/40">Loading…</p>
                  <p x-show="notesOf(p).state === 'error'" class="text-sm text-error font-mono break-all" x-text="notesOf(p).err"></p>
                  <template x-if="talkSub === 'talk' && compose.open === 'new'">${composer('new')}</template>
                  <p x-show="talkSub === 'talk' && notesOf(p).state === 'ok' && !notesOf(p).rows.length" data-shown="empty" class="text-base text-base-content/50">None yet.</p>
                  <div x-show="talkSub === 'talk'" class="flex flex-col gap-3" data-pattern="list" data-part="list">
                    <template x-for="t in notesOf(p).rows" :key="t.id">
                      <article class="min-w-0 rounded-box border border-base-300" data-part="item" data-talk-thread :data-id="t.id">
                        <div class="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 pt-2.5 text-xs text-base-content/50">
                          <i class="ph text-lg" :class="voiceOf(t.author)"></i>
                          <span class="font-mono" data-part="meta" x-text="t.author"></span><span class="tabular-nums" data-part="meta" x-text="t.day"></span>
                          <span x-show="sectionOf(p, t)" class="badge badge-sm badge-ghost" data-talk-section x-text="'§ ' + sectionOf(p, t)"></span>
                        </div>
                        <p class="px-3 mt-1 text-base whitespace-pre-line break-words" data-part="body" x-text="t.text"></p>
                        <ul x-show="t.count" class="mt-2 mx-3 flex flex-col gap-2" data-part="body">
                          <template x-for="r in t.replies" :key="r.id">
                            <li class="min-w-0 border-l-2 border-base-200 pl-3" :style="{ marginLeft: Math.min(r.depth - 1, 3) + 'rem' }" data-talk-reply>
                              <div class="flex flex-wrap items-center gap-x-2 text-xs text-base-content/50">
                                <i class="ph text-base" :class="voiceOf(r.author)"></i>
                                <span class="font-mono" x-text="r.author"></span><span class="tabular-nums" x-text="r.day"></span>
                              </div>
                              <p class="text-base whitespace-pre-line break-words" x-text="r.text"></p>
                            </li>
                          </template>
                        </ul>
                        <template x-if="compose.open === t.id">${composer('reply')}</template>
                        <div class="flex items-center gap-4 px-3 py-2 mt-2 border-t border-base-200 text-sm text-base-content/70" data-part="actions">
                          <button type="button" @click="openCompose(t.id)" class="flex items-center gap-1 cursor-pointer hover:text-primary" data-talk-reply-open>
                            <i class="ph ph-arrow-bend-up-left"></i>Reply</button>
                          <button type="button" @click="makeTask(p, t)" class="flex items-center gap-1 cursor-pointer hover:text-primary ml-auto" data-talk-task>
                            <i class="ph" :class="copied === 'task:' + t.id ? 'ph-check' : 'ph-copy'"></i>Copy inquiry prompt</button>
                        </div>
                      </article>
                    </template>
                  </div>
                  <p x-show="talkSub === 'log' && notesOf(p).state === 'ok' && !notesOf(p).runs.length" data-shown="empty" class="text-base text-base-content/50">None yet.</p>
                  <ol x-show="talkSub === 'log'" class="flex flex-col" data-talk-log>
                    <template x-for="n in notesOf(p).runs" :key="n.id">
                      <li class="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-2 py-2 border-b border-base-200 last:border-0" data-talk-run>
                        <span class="text-xs tabular-nums text-base-content/50 pt-1" x-text="n.day.slice(5)"></span>
                        <div class="min-w-0">
                          <div class="flex items-center gap-1 text-xs text-base-content/50"><i class="ph" :class="voiceOf(n.author)"></i><span class="font-mono" x-text="n.author"></span>
                            <span x-show="n.count" class="tabular-nums" x-text="'· ' + window.plural(n.count, 'reply', 'replies')"></span>
                            <button type="button" @click="opened[n.id] = !opened[n.id]" :aria-expanded="String(!!opened[n.id])" aria-label="Whole note"
                                    class="ml-auto size-6 grid place-items-center rounded-md text-sm hover:text-primary hover:bg-base-200" data-talk-run-open>
                              <i class="ph" :class="opened[n.id] ? 'ph-caret-up' : 'ph-caret-down'"></i></button></div>
                          <p class="text-base whitespace-pre-line break-words cursor-pointer" :class="opened[n.id] ? '' : 'line-clamp-2'" @click="opened[n.id] = !opened[n.id]" x-text="n.text"></p>
                        </div>
                      </li>
                    </template>
                  </ol>
                </section>`,
    };
  },
  members({ job }) {
    return {
      talkSub: 'talk', compose: { open: '', text: '', section: '', busy: false, err: '' }, opened: {},
      // Who spoke, as an icon: the owner (signed as "owner", or with the
      // signed-in GitHub login), a model invited to the talk page, another
      // model, or a session, which is every other author.
      voiceOf(author){
        const a = String(author || '');
        if (a === 'owner' || (this.login && a === this.login)) return 'ph-user-circle text-primary';
        if (/^invited:/.test(a)) return 'ph-envelope-open text-info';
        if (/^(codex|gemini|grok)\b/.test(a)) return 'ph-sparkle text-accent';
        return 'ph-robot text-base-content/50';
      },
      openCompose(key){
        this.compose = { open: this.compose.open === key ? '' : key, text: '', section: '', busy: false, err: '' };
      },
      // A new topic or a reply, appended through kits/notes.js and signed with
      // the signed-in GitHub login. The kit announces the notes the store then
      // holds, which redraws the tab.
      async post(p){
        const c = this.compose, text = c.text.trim();
        if (!text || c.busy) return;
        c.busy = true; c.err = '';
        try {
          await job('post a note', async () => {
            if (!window.Notes) await window.gh.load('kits/notes.js', { retry: true });
            const N = window.Notes, gh = this.notesGh();
            const about = c.open === 'new' ? this.charterAbout(p) + (c.section ? '#' + c.section : '') : 'note:' + c.open;
            const author = this.login = await N.author(gh);
            await N.append(gh, N.make({ about, text, author }));
          }, 'tap');
          this.compose = { open: '', text: '', section: '', busy: false, err: '' };
        } catch (e) {
          c.busy = false; c.err = String(e?.message || e);
        }
      },
      // The request an invited model is given: the program, its charter, and
      // the threads no one has answered, with how to read and reply.
      invitePrompt(p){
        const open = this.notesOf(p).rows.filter(t => !t.count);
        const lines = open.map(t => '- ' + t.id + (this.sectionOf(p, t) ? ' (§ ' + this.sectionOf(p, t) + ')' : '') + ', '
          + t.author + ', ' + t.day + ': ' + (window.Notes?.title ? window.Notes.title(t.text) : t.text.split('\n')[0].slice(0, 90)));
        return [wording('talk_invite', { program: p.label || p.name }),
          wording('talk_invite_charter', { charter: this.charterAbout(p) }),
          open.length ? 'Threads with no reply:\n' + lines.join('\n') : wording('talk_invite_none_open'),
          wording('talk_invite_reply'),
          wording('talk_invite_end')].join('\n\n');
      },
      invite(p){ this.copy(this.invitePrompt(p), 'invite'); },
      // An inquiry from a thread: the inquiries skill opens it, so the prompt
      // names the thread and its program.
      makeTask(p, t){
        this.copy(wording('talk_inquiry', { name: p.name, thread: t.id, program: p.label || p.name,
          charter: this.charterAbout(p) + (t.fragment ? '#' + t.fragment : ''), opening: t.text.split('\n')[0].slice(0, 200) }), 'task:' + t.id);
      },
    };
  },
};
