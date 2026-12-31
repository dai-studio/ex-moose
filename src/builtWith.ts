// "Built with DAI Studio" badge and its dialog, matching ex-fireplace.
import './builtWith.css';

const picture = (content: string) =>
  `<svg viewBox="0 0 120 72" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${content}</svg>`;

/** The same six steps in the plan and in its progress. */
const steps = [
  [8, 12],
  [48, 12],
  [88, 12],
  [88, 44],
  [48, 44],
  [8, 44],
] as const;
const stepBoxes = steps
  .map(([x, y]) => `<rect x="${x}" y="${y}" width="24" height="16" rx="3"/>`)
  .join('');
const stepArrows =
  '<path d="M34 20h11M42 17l3 3-3 3M74 20h11M82 17l3 3-3 3M100 30v11M97 38l3 3 3-3M86 52H75M78 49l-3 3 3 3M46 52H35M38 49l-3 3 3 3"/>';
const ticks = steps
  .map(([x, y]) => `<path stroke-width="2.5" d="M${x + 7} ${y + 8.5}l3.5 3.5 6.5-7"/>`)
  .join('');

const REPO = 'https://github.com/dai-studio/ex-moose';

/** How the game came about, in order. Each picture hints at what its document looks like. */
const stages = [
  {
    title: 'Design',
    text: 'The world, characters, rules and levels',
    href: 'https://dai.studio/blog/ex-moose-design',
    // Groups full of detail, joined up.
    picture: picture(
      '<rect x="6" y="6" width="46" height="27" rx="4"/><rect x="68" y="6" width="46" height="27" rx="4"/><rect x="6" y="43" width="46" height="23" rx="4"/><rect x="68" y="43" width="46" height="23" rx="4"/><path d="M52 19h16M29 33v10M91 33v10M52 55h16"/><path fill="currentColor" stroke="none" d="M12 12h15v6H12zM31 12h15v6H31zM12 21h15v6H12zM31 21h15v6H31zM74 12h15v6H74zM93 12h15v6H93zM74 21h15v6H74zM93 21h15v6H93zM12 51h9v7h-9zM25 51h9v7h-9zM38 51h9v7h-9zM74 51h9v7h-9zM87 51h9v7h-9zM100 51h9v7h-9z"/>',
    ),
  },
  {
    title: 'Plan',
    text: 'The implementation plan',
    href: 'https://dai.studio/blog/ex-moose-plan',
    picture: picture(stepBoxes + stepArrows),
  },
  {
    title: 'Progress',
    text: 'Progress tracked during implementation',
    href: 'https://dai.studio/blog/ex-moose-progress',
    picture: picture(stepBoxes + stepArrows + ticks),
  },
];

const link = (href: string, content: string) => `<a href="${href}" target="_blank" rel="noopener">${content}</a>`;

function createDialog() {
  const dialog = document.createElement('dialog');
  dialog.id = 'built';
  dialog.setAttribute('aria-labelledby', 'built-title');
  // The inner div fills the dialog, so that a click on the dialog itself is one outside it.
  dialog.innerHTML = `<div>
    <header>
      <h2 id="built-title">How this moose was built</h2>
      <button type="button" aria-label="Close" title="Close"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    </header>
    <p>From a design to a town full of complaints, in three DAI Studio documents.</p>
    <ol role="list">${stages.map((s) => `<li>${link(s.href, `${s.picture}<strong>${s.title}</strong> <span>${s.text}</span>`)}</li>`).join('')}</ol>
    <footer>
      ${link('https://dai.studio', 'Visit DAI Studio')}
      ${link('https://about.dai.studio', 'Docs and blog')}
      ${link(REPO, 'Source code, under the BSD 2-Clause license')}
    </footer>
  </div>`;
  dialog.querySelector('button')!.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  return dialog;
}

/** Makes the badge open the dialog. `onToggle` lets the game pause and ignore input meanwhile. */
export function setUpBuiltWith(badge: HTMLAnchorElement, onToggle: (open: boolean) => void) {
  const dialog = createDialog();
  badge.after(dialog);
  badge.setAttribute('role', 'button');
  badge.setAttribute('aria-haspopup', 'dialog');
  badge.addEventListener('click', (e) => {
    // Leave "open in a new tab" and the like to the browser.
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onToggle(true);
    dialog.showModal();
  });
  dialog.addEventListener('close', () => {
    // The dialog hands focus back to the badge, where Enter would reopen it instead of reaching the game.
    badge.blur();
    onToggle(false);
  });
}
