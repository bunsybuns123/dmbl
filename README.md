# Dumble

A privacy-oriented Windows screen-sharing companion. Open a website in a separate browser session and keep a persistent and fully private ChatGPT workspace available by keyboard.

## [Download Dumble.exe for Windows x64](https://github.com/bunsybuns123/dmbl/releases/latest/download/Dumble.exe)

1. Download **Dumble.exe** from [Releases](https://github.com/bunsybuns123/dmbl/releases/latest).
2. Keep it in a folder you trust and double-click it. The first launch shows a setup window while extracting the included runtime to Local AppData. Allow a few minutes. Later launches reuse it. (if a Windows security screen pops up, open the files' properties and press Allow)
3. Enter a website address and press **Start**. Press **Ctrl+Shift+F9** to open the private ChatGPT window. Other controls are below. 

## Shortcuts and privacy

| Shortcut | Action |
| --- | --- |
| Ctrl+Shift+F9 | Show or hide ChatGPT without losing the conversation |
| Ctrl+Shift+F8 | Copy the active window to the system clipboard |
| Ctrl+V | Paste manually after the panel confirms 100% |


## Optional developer build

On Windows x64 install Python 3.11+, x64 Node.js 22.12+ with npm, and .NET Framework 4.8. Run the following in the repository root.

    python build.py

The build verifies the pinned Electron and Chrome for Testing archives, installs locked dependencies with lifecycle scripts disabled and produces dist/Dumble.exe and its SHA-256 file. Only publish the executable and checksum. Third-party components retain their own licenses. Font licenses are included in app/ui/fonts.
