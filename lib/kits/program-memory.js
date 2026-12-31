// kits/program-memory.js: the Memory tab of a program (window.ProgramMemory): what its
// standing session has learned, from the memory.json the session reloads
// (Programs.rows, memory), as the Personas view draws it (kits/memory-list.js).
//
// A part of the Program view (alpineComponents/program.js, PROGRAM_PARTS, which
// says when it opens): its members become the view's own, so `this` is the view.
window.ProgramMemory = {
  seats: () => ({
    memory: `
                <section x-show="tabOf(p) === 'memory' && hasToken()" x-effect="visible && tabOf(p) === 'memory' && loadMemory(p)" role="tabpanel" class="min-w-0 pb-8" data-program-memory>
                  <p x-show="memoryOf(p).state === 'loading'" class="text-base text-base-content/40">Loading…</p>
                  <p x-show="memoryOf(p).state === 'none'" data-shown="empty" class="text-base text-base-content/50">No entries yet.</p>
                  <p x-show="memoryOf(p).state === 'error'" class="text-sm text-error font-mono break-all" x-text="memoryOf(p).err"></p>
                  <div x-show="memoryOf(p).state === 'ok'" class="-mt-3" x-html="memoryOf(p).html || ''"></div>
                </section>`,
  }),
  members({ keep }) {
    return {
      memoryOf(p){ return this.memories[p.key] || { state: 'loading' }; },
      loadMemory(p){
        const [repo, path] = p.memory.split(/:(.*)/s);
        return keep(this.memories, p.key, 'memory', 'The memory of ' + p.label, async () => {
          if (!window.MemoryList) await window.gh.load('kits/memory-list.js', { retry: true });
          const { text } = await new window.GH({ token: window.TOKEN, repo, ref: repo === p.repo ? p.ref || 'main' : 'main' }).get(path);
          return { html: window.MemoryList.html(JSON.parse(text)) };
        }, { absent: 'none' });
      },
    };
  },
};
