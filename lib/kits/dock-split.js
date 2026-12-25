// dock-split.js — the former path of kits/drag-splitter.js (window.dragSplitter).
// mehrlander/budget-drs still loads this file and calls window.dockSplit; delete
// it when that repository has moved.
return (window.dragSplitter ? Promise.resolve() : gh.load('kits/drag-splitter.js'))
  .then(() => {
    window.dockSplit = window.dragSplitter;
  });
