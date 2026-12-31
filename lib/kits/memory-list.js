// kits/memory-list.js: a standing session's memory as three short lists
// (window.MemoryList): its insights, what it has learned of the owner, and the
// mistakes it avoids, each entry with the days it was seen.
//
//   MemoryList.html(memory)   the lists as markup, an empty one left out
//   MemoryList.count(memory)  the entries in all three
//
// A memory is a memory.json that skills/hooks/memory.py writes. The Personas view
// and the Program view's Memory tab draw it.
(() => {
  const LISTS = [['insights', 'Insights', 'ph-sparkle'], ['owner', 'The owner', 'ph-user'], ['mistakes', 'Mistakes to avoid', 'ph-warning']];
  const day = (d) => new Date(d + 'T00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  window.MemoryList = {
    count: (memory) => LISTS.reduce((n, [k]) => n + (memory?.[k]?.length || 0), 0),
    html: (memory) => { const esc = window.esc; return LISTS.filter(([k]) => memory?.[k]?.length).map(([k, title, icon]) => `<section class="pt-3" data-memory-list="${k}">
                <h2 class="flex items-center gap-2 pb-1 text-sm font-medium text-base-content/60"><i class="ph ${icon} text-base" aria-hidden="true"></i>${title}</h2>
                <ul class="divide-y divide-base-200" data-pattern="list">${memory[k].map(e => `<li class="py-2.5 text-base" data-part="item" data-memory-entry="${esc(e.id)}" data-prop-each="memory"><span data-prop="memory-text">${window.markdownHtml.line(e.text)}</span>
                  <span class="whitespace-nowrap text-sm text-base-content/50" data-prop="memory-seen" data-title-tip="${esc((e.seen || []).join(', '))}">${esc((e.seen || []).map(day).join(', '))}</span></li>`).join('')}</ul></section>`).join('')
      || '<p class="pt-3 text-base text-base-content/60">No entries yet.</p>'; },
  };
})();
