# Third-party notices: motion components

No third-party component source code was copied into this frontend.

The motion layer was planned around a small set of library components. Each was hand-built in
plain React, CSS keyframes and inline SVG instead, with no new dependencies (no framer-motion,
GSAP, three.js or WebGL). Installing them through the shadcn CLI would first need
`npx shadcn@latest init`, which is interactive and rewrites project config. 21st.dev installs
also need an account.

| Planned component | Source it is modelled on | Hand-built as |
|---|---|---|
| React Bits "Count Up" (CountUp-TS-TW) | https://reactbits.dev (repo https://github.com/DavidHDev/react-bits, MIT + Commons Clause) | `CountUp` in `src/components/Motion.tsx` |
| React Bits "Status Mark" | same | `CheckMark` and `StepList` in `src/components/Motion.tsx` |
| 21st.dev "AI Voice Input" | https://21st.dev (licence set per component by its author) | `VoiceBars` in `src/components/Motion.tsx`, beside the existing record button |
| 21st.dev "File Upload" | same | not built: the existing photo input already gives a large labelled tap target |

All of it respects `prefers-reduced-motion` through `useReducedMotion` in `src/lib/motion.ts`.

If library code is copied in later, add its source URL, licence and copyright line to this file.
