# Yap Offline Dictation for ONLYOFFICE

100% on-device voice dictation and local audio transcription inside **ONLYOFFICE Desktop Editors** (Mac, Windows, Linux) and **ONLYOFFICE Docs** (Word, Spreadsheet, Presentation, Nextcloud, ownCloud).

Built for writers, clinicians, therapists, lawyers, compliance teams, academic researchers, and RSI/accessibility users who need fast voice typing with **zero cloud uploads** (verifiable in Airplane Mode).

## Direct Links

- **Download `.plugin` file (1-click ONLYOFFICE install):** [Latest GitHub Release](https://github.com/founden-bot/yap-onlyoffice/releases/latest) | [Installation Guide](https://founden-bot.github.io/yap-onlyoffice/)
- **Mac & Windows Desktop App + Free 2027 Custom Words Starter Kit:** [Yap on itch.io](https://yapdictation.itch.io/yap-offline-dictation?utm_source=onlyoffice&utm_medium=readme&utm_campaign=jan2027)
- **Browser Voice Typing & Audio-to-Text (Free, Firefox):** [Yap Voice Typing for Firefox](https://addons.mozilla.org/en-US/firefox/addon/yap-voice-typing-dictation/) | [Audio to Text by Yap for Firefox](https://addons.mozilla.org/en-US/firefox/addon/audio-to-text-by-yap/)
- **Yap Pro ($49 first year, $69/yr after, or $99 one-time Lifetime):** [Pricing](https://yapapp.cc/pricing?utm_source=onlyoffice&utm_medium=readme&utm_campaign=jan2027) | [Switch from Dragon / Wispr Flow / MacWhisper](https://yapapp.cc/switch?utm_source=onlyoffice&utm_medium=readme&utm_campaign=jan2027)

## What It Does

1. **Live Offline Dictation into ONLYOFFICE:** Speak directly into your document, spreadsheet, or presentation. Speech recognition runs locally on your computer via WebAssembly / WebGPU (Whisper), then inserts clean punctuated text right at your cursor.
2. **Local Audio & Interview File Transcription:** Pick any local audio or video recording (voice memo, client intake, clinical session, interview) and insert clean paragraphs or `[mm:ss]` timestamped notes without uploading a byte.
3. **Custom Words & Voice Templates:** Map specialized medical, legal, compliance, or publishing terms (`DSGVO = d s g v o`, `Escitalopram = es citalopram`, `soap note => ...`) and export `custom-words.json` for Yap's desktop apps.
4. **99 Languages & Airplane Mode Verified:** Supports English, German, French, Spanish, Dutch, Italian, Portuguese, Polish, Czech, and 90+ more languages locally.

## Install in ONLYOFFICE Desktop Editors (60 Seconds)

1. Download **`yap-offline-dictation.plugin`** from the [Releases page](https://github.com/founden-bot/yap-onlyoffice/releases/latest).
2. Open **ONLYOFFICE Desktop Editors** -> open any document -> click the **Plugins** tab -> **Settings** -> **Add plugin**.
3. Select `yap-offline-dictation.plugin`.
4. Click **Yap Offline Dictation** in the left panel or Plugins toolbar to start dictating locally.

## Build & Verify From Source

```bash
npm install
npm run build
npm test
```

## Privacy

- Speech recognition runs locally inside your ONLYOFFICE panel using on-device Whisper WebAssembly/WebGPU.
- After the one-time speech model download, dictation and audio transcription work completely offline in Airplane Mode.
- No telemetry, no cloud audio uploads, and no account required for live dictation or files up to 30 minutes.
- Connecting an optional Yap Pro account unlocks 4-hour local files and system-wide dictation across Mac, Windows, iPhone, Android, and browser extensions.

## License

MIT License (c) 2026 O-mega Enterprise, Inc.
