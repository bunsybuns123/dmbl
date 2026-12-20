# Dumble

A Windows screen-sharing companion. Open a website in a separate browser session and keep a persistent ChatGPT workspace available by keyboard.

The local 2.6.4 candidate is under regression testing. The GitHub release has not been updated by this investigation.

## [Download Dumble.exe for Windows x64](https://github.com/bunsybuns123/dmbl/releases/latest/download/Dumble.exe)

1. Download **Dumble.exe** from [Releases](https://github.com/bunsybuns123/dmbl/releases/latest).
2. Keep it in a folder you trust and double-click it. The first launch shows a setup window while extracting the included runtime to Local AppData. Allow a few minutes. Later launches reuse it.
3. Enter a website address and press **Start**. Press **Ctrl+Shift+F9** to sign in to ChatGPT through its normal website.

Only Dumble.exe is needed on a standard Windows 11 x64 system with the built-in .NET Framework 4.8 or later. No npm, Node.js, Python, separate browser download, administrator installation or API key is required. Internet access is needed for online websites and ChatGPT. Website sessions always use the bundled Chrome for Testing browser. Installed Chrome and Edge are never selected. If the bundled browser is missing or cannot start, Dumble reports an error without falling back to another browser. The executable is unsigned. Compare the output of this PowerShell command with the checksum in the release before opening it.

    Get-FileHash .\Dumble.exe -Algorithm SHA256

## Shortcuts and privacy

| Shortcut | Action |
| --- | --- |
| Ctrl+Shift+F9 | Show or hide ChatGPT without losing the conversation |
| Ctrl+Shift+F8 | Copy the active window to the system clipboard |
| Ctrl+V | Paste manually after the panel confirms 100% |

Dumble checks Windows capture exclusion before showing the private window or progress panel. This cannot guarantee privacy in every recorder or sharing application. Test with non-sensitive content first. The launcher and regular browser remain visible to capture. Clipboard history and sync may retain images. Dumble does not automatically paste or send them.

ChatGPT receives content you submit through its website. Sign-in data, saved sites, recent sites and activity persist locally. Removing the executable leaves local app data and cached runtime files in place. Sign out and clear data before sharing a Windows account.

The bundled website session reports its document as visible and focused and suppresses window blur and document visibility-change notifications. Element focus remains native for normal input behavior. This compatibility behavior applies before website scripts load and does not guarantee that all website activity detection is prevented.

The current distribution targets Windows 11 x64. Windows on ARM, different graphics drivers, multiple monitors and other sharing configurations require further validation.

## Optional developer build

On Windows x64 install Python 3.11+, x64 Node.js 22.12+ with npm, and .NET Framework 4.8. Run the following in the repository root.

    python build.py

The build verifies the pinned Electron and Chrome for Testing archives, installs locked dependencies with lifecycle scripts disabled and produces dist/Dumble.exe and its SHA-256 file. Only publish the executable and checksum. Third-party components retain their own licenses. Font licenses are included in app/ui/fonts.
