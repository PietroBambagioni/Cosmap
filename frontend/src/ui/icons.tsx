import type { ReactNode } from 'react'

/** Interface icons, drawn on a 20×20 grid with a 1.6 stroke in the current text color. */
const ICONS = {
  select: <path d="M5.5 3.5 15 9.6l-4.4 1.1-2.2 4.6Z" fill="currentColor" />,
  pan: (
    <path d="M10 2.5v15M2.5 10h15M7.8 4.7 10 2.5l2.2 2.2M7.8 15.3l2.2 2.2 2.2-2.2M4.7 7.8 2.5 10l2.2 2.2M15.3 7.8l2.2 2.2-2.2 2.2" />
  ),
  world: (
    <>
      <circle cx="10" cy="10" r="6.8" />
      <path d="M6.6 8.6a3.8 3.8 0 0 1 2.9-2.7" />
    </>
  ),
  link: (
    <>
      <circle cx="4.5" cy="15.5" r="2" />
      <circle cx="15.5" cy="4.5" r="2" />
      <path d="M5.9 14C8 8.5 12 12 14.1 6" strokeDasharray="1.6 2" />
    </>
  ),
  region: <path d="M4 8.2C3.6 4.9 7.6 3.3 11 4.1s6.3 2.6 5.6 6.2-3.3 6.1-7.1 5.6S4.4 11.4 4 8.2Z" />,
  ornament: (
    <>
      <circle cx="10" cy="10" r="6" />
      <circle cx="10" cy="10" r="3.6" />
      <path d="M10 1.8v1.6M10 16.6v1.6M1.8 10h1.6M16.6 10h1.6" />
    </>
  ),
  image: (
    <>
      <rect x="3" y="4" width="14" height="12" rx="1.5" />
      <circle cx="7.5" cy="8.3" r="1.4" />
      <path d="M3.5 14.5 8 10.6l3 2.6 2.4-2 3.1 2.9" />
    </>
  ),
  text: <path d="M4.5 4.5h11M10 4.5v11M7.6 15.5h4.8" />,
  undo: <path d="M7.5 4.5 4 8l3.5 3.5M4 8h7.5a4.25 4.25 0 0 1 0 8.5H9" />,
  redo: <path d="M12.5 4.5 16 8l-3.5 3.5M16 8H8.5a4.25 4.25 0 0 0 0 8.5H11" />,
  back: <path d="M12 4.5 6.5 10l5.5 5.5" />,
  plus: <path d="M5 10h10M10 5v10" />,
  minus: <path d="M5 10h10" />,
  fit: <path d="M3.5 7.5v-4h4M12.5 3.5h4v4M16.5 12.5v4h-4M7.5 16.5h-4v-4" />,
  eye: (
    <>
      <path d="M2 10s3-5.5 8-5.5 8 5.5 8 5.5-3 5.5-8 5.5S2 10 2 10Z" />
      <circle cx="10" cy="10" r="2.3" />
    </>
  ),
  eyeOff: <path d="M3 3l14 14M8.1 4.8A7.6 7.6 0 0 1 10 4.5c5 0 8 5.5 8 5.5a14 14 0 0 1-2.4 3M12 15.2a7.5 7.5 0 0 1-2 .3c-5 0-8-5.5-8-5.5a14 14 0 0 1 2.9-3.5" />,
  lock: (
    <>
      <rect x="4.5" y="9" width="11" height="8" rx="1.5" />
      <path d="M7 9V6.5a3 3 0 0 1 6 0V9" />
    </>
  ),
  unlock: (
    <>
      <rect x="4.5" y="9" width="11" height="8" rx="1.5" />
      <path d="M7 9V6.5a3 3 0 0 1 5.8-1.1" />
    </>
  ),
  up: <path d="M10 15.5v-11M5.5 9 10 4.5 14.5 9" />,
  down: <path d="M10 4.5v11M5.5 11l4.5 4.5 4.5-4.5" />,
  more: (
    <g fill="currentColor" stroke="none">
      <circle cx="5" cy="10" r="1.3" />
      <circle cx="10" cy="10" r="1.3" />
      <circle cx="15" cy="10" r="1.3" />
    </g>
  ),
  close: <path d="M5.5 5.5l9 9M14.5 5.5l-9 9" />,
  panelHide: <path d="M5 5.5 9.5 10 5 14.5M10.5 5.5 15 10l-4.5 4.5" />,
  panelShow: <path d="M15 5.5 10.5 10l4.5 4.5M9.5 5.5 5 10l4.5 4.5" />,
} satisfies Record<string, ReactNode>

export type IconName = keyof typeof ICONS

export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      className="ico"
      viewBox="0 0 20 20"
      width="18"
      height="18"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {ICONS[name]}
    </svg>
  )
}
