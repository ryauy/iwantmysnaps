# Redesign Plan: "Memory Lab"

## Goal
Replace shadcn/ui with a custom, high-end design system from scratch.
Theme: "Memory Lab" - A clean, technical, yet nostalgic interface for processing memories.

## Visual Identity
- **Color Palette**: 
  - Primary: `rgb(255, 252, 0)` (Snapchat Yellow) - used for primary actions/accents.
  - Background: Deep Charcoal/Black `rgb(10, 10, 10)` or crisp White `rgb(250, 250, 250)`.
  - Surface: Subtle off-white or dark gray with glassmorphism effects.
  - Text: High contrast.
- **Typography**: 
  - Headings: `Geist Sans` (Bold, tight tracking).
  - Data/Status: `Geist Mono`.
- **Shapes**: 
  - Containers: Large border radius (24px).
  - Inputs/Buttons: Medium border radius (12px).
  - Micro-interactions: Scale and color shifts.

## Components to Rebuild (Custom)
1.  **Button**: Custom animated button with hover states.
2.  **Card**: Glass-like container with subtle borders.
3.  **Input / Switch**: Custom form elements.
4.  **ProgressBar**: Smooth, animated progress visualization.
5.  **Layout**: Responsive, centered container with "step" indicators.

## Architecture Changes
- Remove `components/ui` (shadcn components).
- Remove `@radix-ui` dependencies where possible (rewrite simple components).
- Refactor `page.tsx` to use new layout components.
- Refactor child components (`Dropzone`, `ConfigurationForm`, `ProgressDashboard`) to consume new design system.

## Execution Steps
1.  [x] Clean up: Remove old UI components.
2.  [x] Styles: Update `globals.css` with new variables and animations.
3.  [x] Primitives: Build `Button`, `Card`, `Input`, `Switch`, `ProgressBar`.
4.  [x] Feature Components: Redesign `Dropzone`, `ConfigurationForm`, `ProgressDashboard`.
5.  [x] Page Layout: Assemble the main page with new stepper and transitions.
