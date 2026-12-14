# စောင်းကောက် · Saung-Gauk (Interactive 3D Burmese Arched Harp)

An interactive 3D **16-string Burmese arched harp (*saung-gauk*)** playable from your laptop keyboard or touchscreen, built with **Three.js**, **Web Audio API**, and **TypeScript + Vite**.

## Features

- **Real Burmese *Saung-Gauk* 3D Model (Three.js):** Antique gold swan-neck arch (*let-yone*) and gilded Bo-leaf finial (*nyaung-ywet*), 16 diagonal silk strings with real-time transverse vibration and left-hand stopping deflection, cascading crimson tassels (*bwe-gyo*), gilded *shwe-za-wa* boat hull (*byat*), deerskin soundboard (*thayay*), and carved four-legged wooden stand (*saung-kye*).
- **4 Classical Modes (*Than*):** Switchable between **ညှင်းလုံး (Hnyin-lon)**, **အောက်ပြန် (Auk-pyan)**, **ပုလဲ (Pale)**, and **မြင်စိုင်း (Myin-zaing)** with a **Burmese vs. 12-TET** intonation toggle.
- **Physical Keyboard & Touch Controls:**
  - **Right Hand (16 strings in 3 vertical octaves):** `U–]` (Treble Str 6–1), `J–'` (Middle Str 11–7), `M–R⇧` (Bass Str 16–12), plus a Linear 1–16 keymap option.
  - **Left Hand (Neck Technique):** `A`/`Shift` (**Ateik Stop +1**), `S` (**Ateik Stop +2**), `D` (**Pitch Bend**), `F` (**Vibrato**), `Space` (**Palm Dampen**), `W`/`E` (**Arpeggio Sweeps**).
- **Demo Songs:** Includes **မြန်မာ့စိတ်ရင်း မြန်မာ့ရှုခင်း (စောင်းတီးလုံး)** transcribed from Jianpu cipher notation with synchronized Burmese lyric captions, plus a classical **ကြိုးသီချင်း (Kyo)** opening phrase.
- **Mobile Responsive:** Dedicated narrow-viewport 3D camera framing, docked HUD, and multi-touch string/modifier pads.

## Development

```bash
npm install
npm run dev
npm run build
```
