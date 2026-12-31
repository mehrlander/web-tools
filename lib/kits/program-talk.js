// kits/program-talk.js: the messages under a program's plots (window.ProgramTalk):
// the talk on its charter and the notes its runs leave, in one list by latest
// activity, the composer, and the prompts it copies for a session. The view reads
// the notes (notesOf); kits/notes.js is the store. It was a tab until 2026-12-31.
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

// The messages drawn at first, and added by each tap on what is left: Testing's
// charter has over a hundred.
const MORE = 10;

window.ProgramTalk = {
  seats() {
    // The composer for a new topic or a reply: a new topic may name a section
    // of the charter, which becomes its locator's #fragment.
    const composer = kind => `
                    <form @submit.prevent="post(p)" class="${kind === 'reply' ? 'mt-2' : ''} flex flex-col gap-2 rounded-box border border-base-300 p-2" data-talk-compose="${kind}">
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
    // One button of a message's own line: an icon, named by its tip.
    const act = (icon, name, click, hook) => `<button type="button" @click="${click}" aria-label="${name}" data-title-tip="${name}" ${hook}
                                  class="size-6 pointer-coarse:size-9 grid place-items-center rounded-md text-base cursor-pointer hover:text-primary hover:bg-base-200">
                            <i class="ph" :class="${icon}"></i></button>`;
    const said = m => `<i class="ph text-base" :class="voiceOf(${m}.author)"></i>
                          <span class="font-mono truncate" data-part="meta" x-text="${m}.author"></span><span class="shrink-0 tabular-nums" data-part="meta" x-text="dayLabel(${m}.day)"></span>`;
    return {
      talk: `
                <!-- The messages: a note on the charter or a section of it
                     heads a thread, its replies beneath, and a run note
                     (isRunNote) stands among them by its date. A message opens
                     short, its first lines and its newest reply; a tap on the
                     words opens it whole. Posting goes through kits/notes.js,
                     whose append re-reads and re-appends on a write race. The
                     copied prompts are for a session; nothing is sent from
                     here. -->
                <section x-show="hasToken() && p.charter" aria-label="Messages" class="flex flex-col min-w-0 mt-5" data-program-talk>
                  <div class="flex flex-wrap items-center gap-x-2 gap-y-1 pb-1.5 border-b border-base-300">
                    <div role="group" aria-label="Show" class="inline-flex items-center gap-0.5 rounded-lg bg-base-200/60 p-0.5">
                      <template x-for="s in [['all', 'All', 'ph-list'], ['rows', 'Talk', 'ph-chats-circle'], ['runs', 'Runs', 'ph-clock-counter-clockwise']]" :key="s[0]">
                        <button type="button" @click="showTalk(s[0])" :aria-pressed="String(talkSub === s[0])" :data-talk-sub="s[0]"
                                class="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm font-medium transition-colors cursor-pointer"
                                :class="talkSub === s[0] ? 'bg-base-100 text-primary shadow-sm' : 'text-base-content/60 hover:text-base-content'">
                          <i class="ph text-base hidden sm:inline" :class="s[2]"></i><span x-text="s[1]"></span>
                          <span class="tabular-nums text-xs opacity-60" x-text="notesOf(p)[s[0]].length || ''"></span></button>
                      </template>
                    </div>
                    <div class="ml-auto flex items-center gap-1 text-base-content/60">
                      ${act("copied === 'invite' ? 'ph-check' : 'ph-copy'", 'Copy an invitation for a session', 'invite(p)', 'data-talk-invite')}
                      <button type="button" @click="openCompose('new')" class="btn btn-xs pointer-coarse:btn-sm btn-primary cursor-pointer" aria-label="New topic" data-talk-new><i class="ph ph-plus"></i><span class="hidden sm:inline">New topic</span></button>
                    </div>
                  </div>
                  <p x-show="notesOf(p).state === 'loading'" class="py-2 text-base text-base-content/40">Loading…</p>
                  <p x-show="notesOf(p).state === 'error'" class="py-2 text-sm text-error font-mono break-all" x-text="notesOf(p).err"></p>
                  <template x-if="composing(p, 'new')"><div class="pt-2">${composer('new')}</div></template>
                  <p x-show="notesOf(p).state === 'ok' && !notesOf(p)[talkSub].length" data-shown="empty" class="py-2 text-base text-base-content/50">None yet.</p>
                  <div class="flex flex-col divide-y divide-base-200" data-pattern="list" data-part="list">
                    <template x-for="t in notesOf(p)[talkSub].slice(0, talkLimit)" :key="t.id">
                      <article class="min-w-0 py-2" data-part="item" :data-talk-thread="t.run ? null : ''" :data-talk-run="t.run ? '' : null" :data-id="t.id">
                        <div class="flex items-center gap-x-2 min-w-0 text-xs text-base-content/50">
                          ${said('t')}
                          <i x-show="t.run" class="ph ph-clock-counter-clockwise shrink-0 text-base" data-title-tip="Run note" aria-label="Run note"></i>
                          <span x-show="sectionOf(p, t)" class="badge badge-sm badge-ghost min-w-0 truncate" data-talk-section x-text="'§ ' + sectionOf(p, t)"></span>
                          <span class="ml-auto shrink-0 flex items-center" data-part="actions">
                            ${act("'ph-arrow-bend-up-left'", 'Reply', 'openCompose(t.id)', 'data-talk-reply-open')}
                            ${act("copied === 'task:' + t.id ? 'ph-check' : 'ph-compass'", 'Copy a prompt that opens an inquiry', 'makeTask(p, t)', 'data-talk-task')}
                          </span>
                        </div>
                        <div class="cursor-pointer" @click="openTalk(t.id)" data-talk-open>
                          <p class="text-base whitespace-pre-line break-words" :class="opened[t.id] ? '' : t.run ? 'line-clamp-2' : 'line-clamp-3'" data-part="body" x-text="t.text"
                             role="button" tabindex="0" :aria-expanded="String(!!opened[t.id])" @keydown.enter="openTalk(t.id)"></p>
                          <button type="button" x-show="!opened[t.id] && t.count > 1" class="mt-1 text-sm tabular-nums text-base-content/60 hover:text-primary cursor-pointer"
                                  data-talk-earlier x-text="'+' + window.plural(t.count - 1, 'earlier reply', 'earlier replies')"></button>
                          <ul x-show="t.count" class="mt-1.5 flex flex-col gap-1.5" data-part="body">
                            <template x-for="r in (opened[t.id] ? t.replies : t.newest)" :key="r.id">
                              <li class="min-w-0 border-l-2 border-base-300 pl-3" :style="{ marginLeft: opened[t.id] ? Math.min(r.depth - 1, 3) + 'rem' : null }" data-talk-reply>
                                <div class="flex items-center gap-x-2 min-w-0 text-xs text-base-content/50">${said('r')}</div>
                                <p class="text-base whitespace-pre-line break-words" :class="opened[t.id] ? '' : 'line-clamp-2'" x-text="r.text"></p>
                              </li>
                            </template>
                          </ul>
                        </div>
                        <template x-if="composing(p, t.id)">${composer('reply')}</template>
                      </article>
                    </template>
                  </div>
                  <button type="button" x-show="notesOf(p)[talkSub].length > talkLimit" @click="talkLimit += ${MORE}" data-talk-more
                          class="self-start py-2 text-sm tabular-nums text-base-content/60 hover:text-primary cursor-pointer" x-text="'+' + (notesOf(p)[talkSub].length - talkLimit) + ' older'"></button>
                </section>`,
    };
  },
  members({ job }) {
    return {
      talkSub: 'all', talkLimit: MORE, compose: { at: '', open: '', text: '', section: '', busy: false, err: '' }, opened: {},
      // Who spoke, as an icon: the owner (signed as "owner", or with the
      // signed-in GitHub login), a model invited to the talk, another
      // model, or a session, which is every other author.
      voiceOf(author){
        const a = String(author || '');
        if (a === 'owner' || (this.login && a === this.login)) return 'ph-user-circle text-primary';
        if (/^invited:/.test(a)) return 'ph-envelope-open text-info';
        if (/^(codex|gemini|grok)\b/.test(a)) return 'ph-sparkle text-accent';
        return 'ph-robot text-base-content/50';
      },
      showTalk(k){ this.talkSub = k; this.talkLimit = MORE; },
      // A drag that selected words is not a tap on them.
      openTalk(id){ if (!String(window.getSelection?.() || '')) this.opened[id] = !this.opened[id]; },
      // The composer belongs to the program it was opened on, so a draft waits
      // there while the reader looks at another.
      composing(p, key){ return this.compose.open === key && this.compose.at === p.key; },
      openCompose(key){
        const at = this.page?.key || '', shut = this.composing({ key: at }, key);
        this.compose = { at, open: shut ? '' : key, text: '', section: '', busy: false, err: '' };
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
          // Under Runs a new topic would not show.
          if (c.open === 'new' && this.talkSub === 'runs') this.showTalk('all');
          // Another composer may be open by now, and its draft stays.
          if (this.compose === c) this.compose = { at: '', open: '', text: '', section: '', busy: false, err: '' };
        } catch (e) {
          c.busy = false; c.err = String(e?.message || e);
          if (this.compose !== c) window.__note?.(e, { where: 'kits/program-talk.js', why: 'a note was not posted' });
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
