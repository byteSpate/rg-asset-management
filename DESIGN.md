---
name: Rising Group Assets
description: Rising Group's asset management app, dressed in Rising's own sunrise.
colors:
  brand: "#15a64d"
  brand-strong: "#0e7a38"
  brand-deep: "#0b4f27"
  brand-tint: "#e8f5ec"
  sun: "#fcb813"
  sun-tint: "#fef4d8"
  sun-ink: "#6e4a00"
  ink: "#231f20"
  ink-strong: "#141112"
  ink-body: "#2b2627"
  ink-soft: "#49423f"
  ink-muted: "#675f5c"
  line: "#e5e2da"
  line-strong: "#cfcac0"
  surface: "#ffffff"
  surface-subtle: "#f7f7f3"
  surface-sunken: "#efede6"
  surface-hover: "#f3f2ec"
  info: "#1f5fa8"
  info-tint: "#eaf1fa"
  success: "#0e7a38"
  success-tint: "#e8f5ec"
  warning: "#6e4a00"
  warning-tint: "#fef4d8"
  warning-line: "#f6dc96"
  danger: "#b3261e"
  danger-tint: "#fcf1f0"
  focus: "#0e7a38"
typography:
  display:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.025em"
    fontVariation: "'wdth' 112"
  headline:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.025em"
    fontVariation: "'wdth' 112"
  title:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 700
    lineHeight: 1.5
    fontVariation: "'wdth' 112"
  body:
    fontFamily: "Atkinson Hyperlegible Next, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "Atkinson Hyperlegible Next, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.6
  reference:
    fontFamily: "Atkinson Hyperlegible Mono, ui-monospace, monospace"
    fontSize: "14px"
    fontWeight: 500
rounded:
  md: "5.76px"
  lg: "7.2px"
  xl: "10.08px"
  2xl: "12.96px"
  full: "9999px"
spacing:
  row-y: "10px"
  panel-x: "16px"
  panel-y: "12px"
  page-x-phone: "16px"
  page-x-desktop: "32px"
  page-y: "24px"
components:
  button-primary:
    backgroundColor: "{colors.brand-strong}"
    textColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    height: "32px"
  button-primary-hover:
    backgroundColor: "{colors.brand-deep}"
  button-outline:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
  button-danger-ghost:
    textColor: "{colors.danger}"
  panel:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.xl}"
  field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    height: "36px"
  band:
    backgroundColor: "{colors.brand-deep}"
    textColor: "{colors.surface}"
  nav-item-active-on-band:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.brand-deep}"
    rounded: "{rounded.lg}"
  sun-badge:
    backgroundColor: "{colors.sun}"
    textColor: "{colors.ink}"
    rounded: "{rounded.full}"
---

# Design System: Rising Group Assets

## Overview

**Creative North Star: "Sunrise"**

Rising Group's logo is the system. A deep-green band carries the logo the way the logo carries
the company's name, and the logo's yellow sun arc becomes the app's one signal: something is
waiting for you. Everything else is warm black on a warm off-white ground, quiet enough that
non-technical staff see only what they must act on.

It is a working tool, used all day at office desks and on phones on the store and warehouse
floor. Density is moderate, contrast is high enough for glare, and type was chosen for
legibility first. The user ruled out four looks: plain and grey, playful, cold and corporate,
and hard to read.

**Key Characteristics:**
- A deep-green band: the sidebar on desktop, the top bar on phones.
- The yellow sun means "waiting for you" and nothing else.
- Rising green is for actions and for "done".
- A warm off-white page ground with white working panels, bordered rather than shadowed.
- Wide Archivo headings that echo GROUP in the logo, Atkinson Hyperlegible for everything people
  read, and a mono face for reference numbers.

## Colors

All the colours come from Rising's logo: green, sun-yellow and warm black, with warm neutrals
between them.

### Primary
- **Rising Green** (#15a64d): the logo's green. Use it only for the logo and large marks; it is
  3:1 on white, too faint for text or small controls.
- **Action Green** (#0e7a38): primary buttons, links, reference numbers, the "done" state and the
  focus ring on light areas. White text on it is 5.4:1.
- **Band Green** (#0b4f27): the band (sidebar and phone top bar), and the sign-in panel. Hover for
  primary buttons.

### Secondary
- **Sun** (#fcb813): the logo's sun. Use it for waiting-for-you counts, the sun arc mark, unread
  badges, "Assets" on the band, and the focus ring on the band. Always paired with ink text,
  never white.
- **Sun Ink on Sun Tint** (#6e4a00 on #fef4d8): warning panels and setup checks.

### Neutral
- **Logo Black** (#231f20): the main ink, the logo's warm black.
- **Muted Ink** (#675f5c): secondary text, 5.9:1 on white.
- **Warm Ground** (#f7f7f3): the page background.
- **Panel White** (#ffffff): working panels, fields and dialogs.
- **Warm Line** (#e5e2da): panel borders and row dividers.

### Named Rules
**The One Sun Rule.** Yellow means "this is waiting for you." It never decorates, and it never
marks anything else.

**The Quarantine Rule.** Colour appears only where it carries meaning: green for actions and done,
sun for waiting, red for danger. Everything else is ink on warm neutrals.

## Typography

**Display Font:** Archivo, semi-expanded (`font-stretch: 112%`), with system-ui as the fallback.
**Body Font:** Atkinson Hyperlegible Next, with system-ui as the fallback.
**Label/Mono Font:** Atkinson Hyperlegible Mono, for reference numbers and codes.

**Character:** Wide, sturdy headings with the stance of the logo's GROUP letters, over a body face
drawn for people who find reading hard. Readable before stylish.

### Hierarchy
- **Display** (700, 28px, 1.25): sign-in titles.
- **Headline** (700, 22px on desktop, 18px on phones, 1.25): page titles.
- **Title** (700, 16px, 1.5): panel headings.
- **Body** (400, 14px, 1.6): all working text.
- **Label** (500, 12px): captions, table headers, hints.
- **Reference** (mono, 500, 14px): REQ-2026-0001, RG-AST-00001, ID Codes and department codes.

### Named Rules
**The Number-Is-Identity Rule.** Record numbers are always set in the mono face, in Action Green
where they link.

**The No-Fine-Print Rule.** Nothing in a working screen is under 12px. Inputs are 16px on phones,
so iOS doesn't zoom.

## Layout

On desktop (768px and up), a fixed 240px band sits on the left with a sticky white top bar beside
it. Content is capped at 72rem and padded 32px left and right and 24px top and bottom.

Below 768px the band becomes a 56px green top bar, navigation moves into a bottom drawer, and the
page padding is 16px. Below 640px, tables of people turn into stacked cards, so row actions stay
on screen.

Panels hold rows padded 16px by 10–12px. Touch targets are at least 44px on phones.

## Elevation & Depth

The system is flat. Depth comes from tone: white panels on the warm ground, separated by a 1px
warm line. Shadows appear only on floating layers (the dialog, the drawer, popovers and toasts),
which use the component library's default soft shadows.

**The Flat Panel Rule.** A panel declares itself with a border or a shadow, never both. Working
panels use the border.

## Shapes

The corners are softly rounded and modest. Fields and buttons use 7.2px, panels 10px, the drawer
top 13px. Counts and badges are pills.

The only curve with meaning is the sun arc: a half-ring taken from the logo. It is drawn as flat
vector at 16–24px in the app, and at panel scale behind the sign-in panel.

## Components

### Buttons
- **Shape:** 7.2px corners.
- **Primary:** Action Green with white text. Hover goes to Band Green.
- **Outline:** a white button with a warm border, for second actions such as "Import from Excel".
- **Danger ghost:** text in danger red (#b3261e), with a red tint on hover. Used for Deactivate,
  which always confirms first in an AlertDialog.
- **Press:** `scale(0.97)` over 140ms ease-out. Colour changes fade over the same 140ms.

### Panels
- **Corner Style:** 10px.
- **Background:** white on the warm ground.
- **Border:** a 1px warm line, with no shadow.
- **Internal Padding:** 16px.

### Inputs / Fields
- **Style:** a white field with a warm border, 36px tall on desktop and 44px on phones.
- **Focus:** a 3px ring in Action Green at half strength. Links and plain buttons get a 2px
  outline with a 2px offset: Action Green on light areas, Sun on the band.

### Navigation
- **On the band:** white text at 80% strength. The active item is a white pill with Band Green
  text.
- **In the phone drawer (light):** muted ink. The active item is an Action Green pill with white
  text.

### Sun Badge and Sun Arc (signature)
The yellow pill holds waiting and unread counts in bold ink. The arc mark sits beside "Waiting for
me" and beside each waiting row's reference number.

## Do's and Don'ts

### Do:
- **Do** use Action Green (#0e7a38) for every primary action. Keep Rising Green (#15a64d) for the
  logo and large marks.
- **Do** use the white knockout logo (`/brand/rising-logo-white.png`) on the band, and the
  full-colour logo on white.
- **Do** set record numbers in the mono face.
- **Do** confirm risky changes in the AlertDialog, with a red action button.

### Don't:
- **Don't** use yellow for anything except "waiting for you".
- **Don't** put white text on Sun or on Rising Green.
- **Don't** bring back the HRMS red (#FE0101) and green (#028805) glows. They were never Rising's
  colours.
- **Don't** make the app look plain and grey, playful, cold and corporate, or hard to read.
- **Don't** add eyebrow labels above headings, or glyphs (✓ –) in place of words or real icons.
