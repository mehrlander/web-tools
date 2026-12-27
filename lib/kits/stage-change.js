// kits/stage-change.js: a change package on the Stage (window.StageChange): its
// card, the check of what it carries, the git commands that apply it by hand, and
// the commit and draft pull request that apply it here. kits/git-change.js reads
// and applies the package.
//
// A part of the Stage (alpineComponents/stage.js, STAGE_PARTS, which says when it
// opens): its members become the Stage's own, so `this` is the Stage.
window.StageChange = {
  seats: () => ({
    change: `
                <!-- GIT CHANGE HANDOFF CARD -->
                <div x-show="gitChangeItem" class="border border-base-300 rounded-lg bg-base-100 p-3 flex flex-col gap-2.5">
                  <div class="flex items-center justify-between gap-2 flex-wrap border-b border-base-200 pb-2">
                    <a :href="window.RepoAddress.github.tree(gitChangeEnv?.repository || '', gitChangeEnv?.proposed_branch || '')"
                       target="_blank" rel="noopener"
                       class="link link-hover font-mono font-semibold flex items-center gap-1.5 text-base text-primary"
                       data-title-tip="Open proposed branch on GitHub">
                      <i class="ph ph-git-pull-request text-lg"></i>
                      <span x-text="(gitChangeEnv?.repository || '—') + '@' + (gitChangeEnv?.proposed_branch || '—')"></span>
                      <i class="ph ph-arrow-square-out text-xs opacity-60"></i>
                    </a>
                    <div class="flex items-center gap-1.5">
                      <span x-show="gitChangeVerified === 'verified'" class="badge badge-success badge-sm gap-1 font-mono" data-at="git-change-verified"
                            :data-title-tip="'SHA-256 payload checksum matches (' + (gitChangeEnv?.payload?.sha256 || '') + '). Confirms transmission integrity against corruption, not authorship or safety.'">
                        <i class="ph ph-shield-check"></i>sha256 verified
                      </span>
                      <span x-show="gitChangeVerified === 'mismatch'" class="badge badge-error badge-sm gap-1 font-mono" data-at="git-change-mismatch"
                            :data-title-tip="gitChangeVerificationError || 'Checksum mismatch: payload does not match declared SHA-256'">
                        <i class="ph ph-warning-circle"></i>sha256 mismatch
                      </span>
                      <span x-show="gitChangeVerified === 'unchecked'" class="badge badge-warning badge-sm gap-1 font-mono" data-at="git-change-unchecked"
                            :data-title-tip="gitChangeVerificationError">
                        <i class="ph ph-question"></i>sha256 not checked
                      </span>
                      <span x-show="gitChangeVerified === 'verifying'" class="badge badge-ghost badge-sm gap-1 font-mono">
                        <i class="ph ph-circle-notch animate-spin"></i>verifying…
                      </span>
                    </div>
                  </div>

                  <!-- Envelope hashes -->
                  <div class="flex items-center gap-3 text-xs font-mono flex-wrap">
                    <div class="flex items-center gap-1">
                      <span class="opacity-50">base:</span>
                      <span class="font-semibold" x-text="(gitChangeEnv?.base || '').slice(0, 10)"></span>
                      <button type="button" @click="copyGitChangeText(gitChangeEnv?.base, 'Base SHA copied')" data-title-tip="Copy base SHA" class="btn btn-ghost btn-xs w-4 h-4 p-0">
                        <i class="ph ph-copy"></i>
                      </button>
                    </div>
                    <span class="opacity-30">→</span>
                    <div class="flex items-center gap-1">
                      <span class="opacity-50">expected tree:</span>
                      <span class="font-semibold text-primary" x-text="(gitChangeEnv?.expected_tree || '').slice(0, 10)"></span>
                      <button type="button" @click="copyGitChangeText(gitChangeEnv?.expected_tree, 'Tree SHA copied')" data-title-tip="Copy tree SHA" class="btn btn-ghost btn-xs w-4 h-4 p-0">
                        <i class="ph ph-copy"></i>
                      </button>
                    </div>
                    <template x-if="gitChangeEnv?.commit?.author?.name">
                      <div class="flex items-center gap-1 opacity-70">
                        <span class="opacity-50">by</span>
                        <span x-text="gitChangeEnv?.commit?.author?.name"></span>
                      </div>
                    </template>
                  </div>

                  <!-- Commit subject -->
                  <div class="flex flex-col gap-0.5 text-xs">
                    <div class="font-semibold text-sm text-base-content" x-text="gitChangeEnv?.commit?.subject || '—'"></div>
                    <div x-show="gitChangeEnv?.commit?.body" class="text-xs opacity-70 font-mono whitespace-pre-wrap max-h-24 overflow-y-auto" x-text="gitChangeEnv?.commit?.body"></div>
                  </div>

                  <!-- Changed files summary -->
                  <div class="flex flex-col gap-1 text-xs">
                    <div class="flex items-center justify-between opacity-50 font-mono">
                      <span>Changed Files</span>
                      <span x-text="(gitChangeEnv?.changed_files || []).length + ' file(s)'"></span>
                    </div>
                    <div class="max-h-28 overflow-y-auto border border-base-300 rounded p-1 font-mono text-xs flex flex-col gap-0.5 bg-base-200/30">
                      <template x-for="f in (gitChangeEnv?.changed_files || [])" :key="f.path">
                        <div class="flex items-center gap-1.5 py-0.5 px-1 rounded hover:bg-base-200">
                          <span class="badge badge-xs font-mono font-bold"
                                :class="f.status === 'A' ? 'badge-success' : (f.status === 'D' ? 'badge-error' : 'badge-warning')"
                                x-text="f.status || 'M'"></span>
                          <span class="truncate" x-text="f.path"></span>
                        </div>
                      </template>
                    </div>
                  </div>

                  <!-- Downloads & CLI fallback actions -->
                  <div class="flex items-center justify-between gap-2 flex-wrap pt-1 border-t border-base-200/60">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <button type="button" @click="downloadGitChangeEnvelope()" class="btn btn-xs btn-ghost border border-base-300 gap-1 font-normal" data-title-tip="Download envelope file">
                        <i class="ph ph-download-simple"></i>Envelope
                      </button>
                      <button type="button" @click="downloadGitBundle()" class="btn btn-xs btn-ghost border border-base-300 gap-1 font-normal" data-title-tip="Download thin Git bundle">
                        <i class="ph ph-package"></i>Bundle
                      </button>
                      <button type="button" @click="copyGitChangeInstructions()" class="btn btn-xs btn-ghost border border-base-300 gap-1 font-normal" data-title-tip="Copy fallback git CLI commands">
                        <i class="ph" :class="gitChangeInstructionsCopied ? 'ph-check text-success' : 'ph-terminal-window'"></i>CLI
                      </button>
                      <button type="button" @click="copyGitChangeStageLink()" class="btn btn-xs btn-ghost border border-base-300 gap-1 font-normal" data-title-tip="Copy Stage URL link">
                        <i class="ph" :class="gitChangeLinkCopied ? 'ph-check text-success' : 'ph-link'"></i>Stage link
                      </button>
                    </div>
                    <span class="text-xs opacity-50 font-mono italic">Apply via Out below</span>
                  </div>

                  <!-- Status message / errors -->
                  <div x-show="gitChangeApplyStatus || gitChangeApplyError || gitChangeLinkError" class="text-xs font-mono pt-1">
                    <span x-show="gitChangeApplyStatus" class="text-info" x-text="gitChangeApplyStatus"></span>
                    <span x-show="gitChangeApplyError" class="text-error" x-text="gitChangeApplyError"></span>
                    <span x-show="gitChangeLinkError" class="text-warning" x-text="gitChangeLinkError"></span>
                  </div>
                </div>`,
    changeOptions: `
                <!-- Patch options when a git-change is staged -->
                <div x-show="gitChangeItem" class="flex items-center gap-4 flex-wrap text-xs pt-0.5">
                  <label class="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" x-model="gitChangeCreateBranch" class="checkbox checkbox-xs checkbox-primary">
                    <span>Create branch if absent</span>
                  </label>
                  <label class="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" x-model="gitChangeOpenDraftPr" class="checkbox checkbox-xs checkbox-primary">
                    <span>Open draft PR</span>
                  </label>
                </div>`,
  }),
  members() {
    const { changeSlug } = window.StageLink;
    return {
      // ── GIT CHANGE HANDOFF ────────────────────────────────────────────────
      gitChangeVerified: 'idle',
      gitChangeVerificationError: '',
      gitChangeApplyArmed: false,
      gitChangeApplying: false,
      gitChangeApplyStatus: '',
      gitChangeApplyError: '',
      gitChangeCommitResult: null,
      gitChangePrCreated: null,
      gitChangeCreateBranch: true,
      gitChangeOpenDraftPr: true,
      gitChangeInstructionsCopied: false,
      gitChangeLinkCopied: false,
      gitChangeLinkError: '',

      armGitChangeApply() {
        this.gitChangeApplyArmed = true;
        this.sendArmed = true;
      },

      disarmGitChangeApply() {
        this.gitChangeApplyArmed = false;
        this.sendArmed = false;
      },

      async verifyGitChange() {
        const env = this.gitChangeEnv;
        if (!env) {
          this.gitChangeVerified = 'idle';
          return;
        }
        this.gitChangeVerified = 'verifying';
        this.gitChangeVerificationError = '';
        let state = 'unchecked', why = '';
        try {
          if (!window.GitChange && window.gh?.load) await window.gh.load('kits/git-change.js', { retry: true });
          if (!window.GitChange) throw new Error('kits/git-change.js did not load');
          state = 'mismatch';   // from here on, whatever stops it is the package's fault
          const res = await window.GitChange.verifyEnvelope(env);
          if (res.valid) state = 'verified'; else why = res.error || 'Checksum mismatch';
        } catch (e) { why = (state === 'unchecked' ? 'Not checked: ' : '') + (e.message || e); }
        if (env !== this.gitChangeEnv) return;   // another package is staged by now
        this.gitChangeVerified = state;
        this.gitChangeVerificationError = why;
      },

      copyGitChangeText(text, toastMsg) { return this.copied(text, toastMsg); },

      downloadGitChangeEnvelope() {
        const it = this.gitChangeItem;
        if (it?.text) return this.saveFile(it.text, it.name || 'change.git-change.json', 'application/json');
      },

      downloadGitBundle() {
        const env = this.gitChangeEnv;
        if (!env?.payload?.data) return;
        let bytes;
        try { bytes = window.GH.decodeBytes(env.payload.data); }
        catch (e) { return Alpine.store('toast')?.('warning', 'Bundle download failed: ' + e.message, 'alert-error', 4000); }
        return this.saveFile(bytes, changeSlug(env.proposed_branch) + '.git-bundle');
      },

      copyGitChangeInstructions() {
        const env = this.gitChangeEnv;
        if (!env) return;
        const branch = env.proposed_branch || 'feature-branch';
        const bundleFile = changeSlug(branch) + '.git-bundle';
        return this.copied(
`# Apply Git Change via CLI:
# 1. Download ${bundleFile}
# 2. In your local repository clone:
git fetch ${bundleFile} refs/heads/${branch}:${branch}
git checkout ${branch}`, '', 'gitChangeInstructionsCopied');
      },

      async copyGitChangeStageLink() {
        const it = this.gitChangeItem;
        if (!it) return;
        this.gitChangeLinkError = '';
        try {
          await this.copied(await window.StageLink.mintWithLocals([it], location.origin + location.pathname), '', 'gitChangeLinkCopied');
        } catch (e) {
          this.gitChangeLinkError = e.message || 'Link too large for URL fragment';
          Alpine.store('toast')?.('warning', this.gitChangeLinkError, 'alert-warning', 4000);
        }
      },

      async executeGitChangeApply(destOverride) {
        if (this.gitChangeApplying || this.sending) return;
        const env = this.gitChangeEnv;
        if (!env) return;

        const gh = this.gh || Alpine.store('browser').gh;
        if (!gh || !gh.token) {
          Alpine.store('toast')?.('warning', 'GitHub authentication token required to apply changes', 'alert-error', 5000);
          return;
        }

        this.gitChangeApplying = true;
        this.sending = true;
        this.gitChangeApplyStatus = this.sendStatus = 'Verifying change package...';
        this.gitChangeApplyError = '';

        try {
          if (!window.GitChange && window.gh?.load) await window.gh.load('kits/git-change.js', { retry: true });
          if (!window.GitChange) throw new Error('GitChange kit unavailable');

          const repo = destOverride?.repo || env.repository;
          const branch = destOverride?.ref || env.proposed_branch;

          if (branch === 'main' || branch === 'master') {
            throw new Error('Refusing to write directly to default branch: ' + branch);
          }

          const targetGh = (gh.repo === repo) ? gh : new gh.constructor({ token: gh.token, repo, ref: branch });

          // The base is read where the commit lands, whatever repo is on screen.
          const inspected = await window.GitChange.inspectChange(env, {
            baseTree: (await targetGh.req('git/commits/' + env.base)).tree.sha,
            fetchBaseTree: async (sha) => (await targetGh.req('git/trees/' + sha)).tree,
            fetchBaseBlob: (sha) => targetGh.req('git/blobs/' + sha),
          });

          if (!targetGh.commitFiles && window.gh?.load) await window.gh.load('gh-transfer.js', { retry: true });
          if (!targetGh.commitFiles) throw new Error('gh-transfer.js not available');

          this.gitChangeApplyStatus = this.sendStatus = 'Extracting changed files...';
          const filesToCommit = [];
          for (const f of inspected.changedFiles) {
            // A deleted path has a null sha, and a file that only moved has a
            // sha and no bytes: its blob is in the repo already.
            const obj = inspected.objects.get(f.sha);
            filesToCommit.push({
              path: f.path,
              mode: f.mode || '100644',
              sha: f.sha,
              bytes: obj?.data || null,
            });
          }

          const commitMessage = env.commit?.message || env.commit?.subject || 'Apply git change';

          this.gitChangeApplyStatus = this.sendStatus = 'Committing to ' + repo + '@' + branch + '...';
          const commitResult = await targetGh.commitFiles(filesToCommit, {
            branch,
            message: commitMessage,
            refuseDefaultBranch: true,
            requireBaseCommit: env.base,
            expectedTree: env.expected_tree,
            createBranchIfAbsent: this.gitChangeCreateBranch,
            baseCommit: env.base,
            onProgress: (done, total, path, phase) => {
              const msg = phase === 'ok' ? 'Uploaded ' + done + '/' + total + ' files' : 'Uploading ' + path + '...';
              this.gitChangeApplyStatus = this.sendStatus = msg;
            }
          });

          this.gitChangeCommitResult = commitResult;

          const done = commitResult.alreadyApplied
            ? 'Branch ' + branch + ' already has tree ' + env.expected_tree.slice(0, 8)
            : 'Committed ' + commitResult.sha.slice(0, 8) + ' to ' + branch;
          this.gitChangeApplyStatus = this.sendStatus = done;
          if (commitResult.alreadyApplied) {
            Alpine.store('toast')?.('info', 'Branch ' + branch + ' is already up-to-date', 'alert-info', 4000);
          } else {
            Alpine.store('toast')?.('success', 'Applied commit ' + commitResult.sha.slice(0, 8) + ' to ' + branch, 'alert-success', 4000);
          }

          if (this.gitChangeOpenDraftPr && targetGh.createPull) {
            this.gitChangeApplyStatus = this.sendStatus = 'Opening draft PR...';
            const prOpts = {
              title: env.draft_pr?.title || env.commit?.subject || ('Changes for ' + branch),
              body: env.draft_pr?.body || ('Automated git change handoff applied via Web Tools Stage.\n\n' + commitMessage),
              base: env.draft_pr?.base,   // createPull asks for the default branch when there is none
              head: branch,
              draft: true,
            };
            // The commit has landed by now, so a refused pull request is said
            // beside it and not as a failed apply.
            const pr = await targetGh.createPull(prOpts).catch(e => ({ failed: e?.message || String(e) }));
            if (pr.failed) {
              this.gitChangeApplyStatus = this.sendStatus = done;
              this.gitChangeApplyError = 'The draft pull request could not be opened: ' + pr.failed;
              Alpine.store('toast')?.('warning', done + ', but the draft pull request could not be opened: ' + pr.failed, 'alert-warning', 8000);
            } else {
              this.gitChangePrCreated = pr;
              this.gitChangeApplyStatus = this.sendStatus = done + ' (PR #' + pr.number + (pr.alreadyExists ? ' already exists)' : ' created)');
              if (!pr.alreadyExists) Alpine.store('toast')?.('git-pull-request', 'Opened draft PR #' + pr.number, 'alert-success', 5000);
            }
          }

          this.gitChangeApplyArmed = false;
          this.sendArmed = false;
        } catch (err) {
          this.gitChangeApplyError = err.message || String(err);
          this.sendStatus = '';
          Alpine.store('toast')?.('warning', 'Apply failed: ' + this.gitChangeApplyError, 'alert-error', 6000);
        } finally {
          this.gitChangeApplying = false;
          this.sending = false;
        }
      },
    };
  },
};
