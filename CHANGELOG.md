# What's new

The app shows these notes on its What's new page (Settings → App updates → What's new…; on a phone, Settings → What's
new…), and the desktop app in its update popup. Each version has a part that starts with `## ` and its number, then
short points that each start with `- `, written for the people who use the app. Right under that line,
`<!-- date: 2026-11-13T14:05 -->` says when the version came out (the local time, a date alone will do). A picture goes
on a line of its own right after the point it belongs to, indented two spaces so that GitHub keeps the points one list,
as `  <!-- picture: changelog/1.0.10/name.gif | what it shows -->`: the file is in `changelog/` and its version's folder
(PNG, JPEG, GIF or WebP, under about 1.5 MB, a version's under 4 MB), and the words after `|` go under it. Dates and
pictures are comments so that the release text on GitHub, and apps from before the page, never show them as text.
Keep a part, comments and all, under 1,800 characters.
The newest part goes first, and its number is the version the release build makes when it is above every version
out already (otherwise the build is the last one's number plus one). The build copies its version's part into that
release on GitHub, which is where the app reads it for the popup. A push that changes only this file or `changelog/`
makes a new version too, so a fix to an older part's words, dates or pictures is best pushed with the next version.
If a version has no part here, the build lists the first line of each commit since the last release instead.

## 1.1.20
<!-- date: 2026-12-25T23:00 -->
- Fixed in the desktop app: after coming back from the small corner player, the video could stand still or show only a blur while the song went on. This happened when the window had been minimized or fully covered before the player opened.
- A video that falls behind the song now catches up by playing a little faster for a moment. Before, it jumped, and in some videos every jump stopped the picture for a second or more, sometimes several times in a row.

## 1.1.19
<!-- date: 2026-12-25T21:36 -->
- In the desktop app, "When you switch to another app" (Settings, Playback) now opens its player only when another app's window takes up the whole screen, maximized or full screen. Smaller windows, or two side by side, don't open it.
- That player closes when the other window is closed, minimized or made smaller, when its app quits, and when you come back. If another window that takes up the whole screen lies under it, the player stays until that one is gone too.
- You can move and resize the small corner player without it disappearing. It opens where you left it.
- The video in the small corner player plays smoothly as it opens. While another window covers the full player, the full player stops drawing, so your computer has less to do.
- Fixed in the desktop app: a video without a sound track could freeze for several seconds again and again while the song went on, in the full player too.
- Creating an account, signing in with email, and asking for a new password can now run a quick Cloudflare check that you're not a bot. It works in the app and on the website, and most of the time there's nothing to click. Once it's turned on, older versions of the app need this update to sign in with email.

## 1.1.18
<!-- date: 2026-12-24T02:25 -->
- New in Settings, Playback: "When you switch to another app". Choose "Small corner player" or "Cover the screen", and that player opens the moment you leave the app while a song plays, with the same song at the same place. It closes when you come back.
- It works for any song you have open, in a playlist or not, saved or not, and the sound never stops. It shows the video (in the corner), the piano roll, the lyrics and the visualizer. The corner player shows just the main singer's lyrics, unless you turn that off in Playlist.
- You can pause the song from it (and move it, in the small corner player), go back to the full player, or close it until the next time you leave. It is off until you choose one, and in the desktop app only.
- A score with nothing to hear now also ends when the app is out of sight.

## 1.1.17
<!-- date: 2026-12-23T14:23 -->
- multiaudioplayer.com has the Studio layout now, the look of the desktop app, on computers, tablets and phones. Classic is still there: turn off "Experimental Studio layout" in Settings, Appearance.
- On a phone held upright, the video, the lyrics and the piano roll stand on top, the playback buttons under them, and the pages below. Drag the row of buttons up for more of the page or down for more of the picture.
- On a phone held sideways, the picture has the whole screen, and the menu button brings the pages in beside it.
- On a tablet the Studio has bigger buttons. Held upright, it is laid out as on a phone.
- It needs a browser from 2024 or later (Safari 17.4, Chrome 125, Firefox 125). An older one shows Classic, as before.

## 1.1.16
<!-- date: 2026-12-23T10:17 -->
- When a song ends, its video stays on its last picture, also when the app or its tab was out of sight. It could stop partway or jump back to its first picture.
- The Mac app and multiaudioplayer.com are up to date again. 1.1.15 had reached Windows only.
- On a Mac, the tips in the vocal editor name the Mac's own keys, such as Option+L for Loop Mode.

## 1.1.15
<!-- date: 2026-12-23T01:13 -->
whole thing changed

## 1.1.14
<!-- date: 2026-12-18T17:26 -->
- A phone call pauses the song, and it stays paused when the call ends: press Play to go on from the same place. Unplugging headphones, or Bluetooth headphones turning off or going out of range, pauses it too. Plugging them in keeps it playing.
- Songs from your account stream like a video site: they start sooner (about twice as fast in the desktop app), play to the end without stopping on any connection a little faster than the song needs, and one loading wheel replaces the countdown messages.
- Seeking is quick: a jump into what has already loaded takes under a tenth of a second, and a jump further on loads that part first. Projects with many tracks on this device seek faster too.
- Dragging the seek bar shows the picture as you move, and the sound joins in where you let go.
- Preview pictures over the seek bar: point at it, or drag it with a finger, to see that moment of the video with its time. They are made once for each video while no song plays and kept in your account, so your other devices get them too.

## 1.1.13
<!-- date: 2026-12-17T22:16 -->
- The piano roll and the vocal editor show again. Since 1.1.12 removed the track tabs, the roll measured no room under it and drew nothing, so Add track > New vocal track made the score but the editor never appeared. The roll now reaches down to the visualizer (a little taller than in 1.1.11, where the tabs took that space).

## 1.1.12
<!-- date: 2026-12-17T00:00 -->
- Smoother video from your account: Play starts the sound at once with no "Getting ready" (the picture joins in as it loads), a short wait of the picture no longer stops and restarts the whole song, and the sound no longer comes back after Pause.
- One audio engine everywhere, phones and the website included: every track plays from one clock, so they stay within a millisecond of each other, even 40 at once. It reads just ahead of where you are instead of holding whole songs in memory, so low-end devices keep up too. The Audio engine and Load files into memory settings are gone.
- The music never plays faster, slower or jumps to stay with a video, on phones too: the picture follows the music instead, so you never hear it change.
- The meter and waveform under each track have a new look: the song's time and the arrow on top, the waveform below. The panel slides open and shut, and each waveform now sits on the song's timeline, where that track really plays, so the tracks line up with each other.
- Each project shows Files and its size; the arrow opens its files, grouped as Audio, Score and Video.
- Shorter explanations everywhere: each hint is now a sentence or two. They can also be updated at any time without a new version.
- The track tabs at the bottom are gone: each track's card has its own meter and waveform now. The visualizer always shows all tracks.
- A project can be downloaded to a device up to 2 GB. A bigger one shows "Over 2 GB" by its Download button and still opens and plays, streaming from your account.

## 1.1.11
<!-- date: 2026-12-16T12:00 -->
- On the website, swiping sideways through a song with a touchpad or mouse no longer makes the browser show its back arrow and leave the page.
- A project's video from your account streams like a video site: the cover and a spinner show at once, the picture comes within a second or two, a jump loads that part first, and when the picture runs out of data the sound waits with it. The seek bar shows what has arrived.
- Deleting a project while signed in: "Delete on all devices?" and "Only from this device" now each show on one line, instead of the second being squeezed and Load pushed off the panel.
- Your account's instant sync signs in with a one-minute pass instead of your sign-in itself, and files go up four pieces at a time, so syncing takes far fewer requests at the same speed.

## 1.1.10
<!-- date: 2026-12-15T21:00 -->
- Each track card can show a level meter and the track's waveform: press the arrow on the card to open it. Its fader is the track's volume in dB, and a click or drag in the waveform moves the song there.
- A built-in OpenUtau engine: UTAU and DiffSinger voices you have for OpenUtau (also a copy of OpenUtau just unzipped in Downloads) sing on vocal tracks without opening OpenUtau, with real render progress. Their names show [UTAU] or [DiffSinger].
- On the website, UTAU and DiffSinger voices sing right in your browser: edit an OpenUtau track's notes and lyrics there and hear them at once, no computer needed. The desktop app shares each voicebank to your account once so the website can use it.
- Your account now lives on Cloudflare: changes reach your other devices instantly, and files go up and down many pieces at a time. What you have in your account moves over by itself the first time you open this version.
- Projects from your account stream: one opens at once and plays within a second or two, even before its files are all here, and a jump ahead loads that part first. Its files stay on this computer as they arrive, so the next open is instant and works offline. Download keeps a whole project here, and Remove download takes it off again.
- Playlists made or changed on the website now sync, also while a playlist is playing.
- The Mac app gets its update again: 1.1.9's Mac files failed to build.

## 1.1.9
<!-- date: 2026-12-14T19:22 -->
- Singers use much less memory and CPU while you're away: paused and untouched for a while, they rest and give their memory back to Windows, and wake the moment you touch a key or the mouse. The sound is the same.
- At start, only the singers you've used in the last 30 days are pre-loaded; the others load when you open the voice list.
- VOCALOID voices now sing through a built-in engine by default: no plugin window, a track is ready to edit at once, with VOCALOID's own mixer and effects, real render progress and a pause at notes still rendering. Settings → Plugins can switch back to the VOCALOID7 plugin; the two never run together.
- VOCALOID voice names show their real version: [V7], [V6], [V4].
- On the website, your account's files are no longer downloaded onto your device: when you open a song, all its files load from your account at once, many pieces together, then every track and its video appear together, with no jumping. Songs you opened stay in memory, so they open again instantly. A dropped connection no longer stalls loading: it retries, and says why if it can't. Download in Projects keeps a song on your device.
- VOCALOID voices show their real languages, their own first. Changing to a voice with fewer languages switches the part to one it sings, and romaji typed for a Japanese voice sings in Japanese.

## 1.1.8
<!-- date: 2026-12-14T02:13 -->
- Faster uploads of your files: the desktop app sends them straight to Google Drive itself, in bigger pieces, four files at once. On the website, when the browser isn't let send straight to Drive, the Account page says 'through the account server (slower)'.

## 1.1.7
<!-- date: 2026-12-14T00:07 -->
- An Account page (the person icon under Fullscreen): make an account with your email and a password, and edit your profile: picture, name, bio and more.
- The website works like the app on a computer: keyboard shortcuts and hover tips.
- Your projects' files sync with your account too, encrypted, so every project opens on all your devices, even offline.
- A project opens even when its files aren't on this device: each missing one shows in its place with Find file…, and saving keeps it.
- The website shows in search results with its icon and a description, and a preview card when you share the link.
- Signing in from the desktop app signs you in on the website too, and the app shows it as soon as it's back in front.
- A bar shows how many projects are left while your account syncs.
- The account status shows right away when the app opens, the sign-in spinner turns smoothly, and going Back from a sign-in page no longer leaves "Going to …" on the website.

## 1.1.6
<!-- date: 2026-12-13T23:15 -->
- Account: new ways to sign in show up by themselves, without an app update.
- Signing in from the desktop app ends on a "You're signed in" page that opens the app again.
- The website has a Privacy Policy and Terms of Service.

## 1.1.5
<!-- date: 2026-12-11T02:30 -->
- Account: sign in with Google, and your settings, playlists and saved projects stay the same on your PC and phone.
- Several vocal tracks in one singer: VOCALOID7 and Synthesizer V take new vocal tracks into the running one, each with its own mixer strip.
- Edit on a Synthesizer V, VOCALOID7 or VoiSona file brings its voices, settings and mix (a missing voice is asked for), and a new voice gets the closest settings.
- The editor shows every track while you edit, in its color. Delete Track and Change voice can be undone, and each part keeps its undo.
- VOCALOID7's panels show only its own settings, and Change voice asks about its style. Studio 2 voices get the Expression pad.
- Studio 2: a vibrato set on an AI voice is sung and stays editable after a restart, and a note group stops at another group's notes.
- VoiSona: its block is named after its track and can be trimmed.
- Typing follows the singer: VOCALOID7 and VoiSona spread a word over notes their own way.
- Imported tracks are translated for every singer, tempo changes kept, and Studio 2 sings a file's pitch line as drawn.
- Large projects stay smooth: editing many tracks or a long song no longer lags, and Play after a pause doesn't stall.
- The pitch line shows what each singer really sings, high notes too (View → Show Rendered Pitch).
- Switching to another singer is quicker the first time, and VOCALOID7 stays out of the taskbar while it loads.
- Editor fixes: Snap to Grid, Undo while dragging, Insert Lyrics, Merge Notes, pasting between singers, Japanese, Chinese and Korean typing, track names. Grayed commands say why.
- Closing a plugin's window no longer hides the player behind others.
- Hovering over maximize shows Windows' snap layouts.

## 1.1.4
<!-- date: 2026-12-11T00:50 -->
fixes

## 1.1.3
<!-- date: 2026-12-10T22:30 -->
fixes + whatever dodiewowing said
  <!-- picture: changelog/1.1.3/image.png |  -->

## 1.1.2
<!-- date: 2026-12-10T12:00 -->
small lil update:
- Settings → Piano roll: the Edit button on the piano roll can be hidden.
- Note opacity is now one setting for every project, instead of each project keeping its own.
- The editor's Arrangement shows each audio track's waveform instead of an empty block.

## 1.1.1
<!-- date: 2026-12-09T12:00 -->
HUGE new updates to the editor and bug fixes :D (thanks claude)
  <!-- picture: changelog/1.1.1/subway-dunk-on-the-city-court.png |  -->

## 1.1.0
<!-- date: 2026-12-08T00:05 -->
new CRAZY things
  <!-- picture: changelog/1.1.0/neon-r211-subway-at-midnight.png |  -->

## 1.0.29
<!-- date: 2026-12-06T22:06 -->
- Piano roll: the note being sung now lights up in its own color (brighter, or deeper on a light roll), also for a part you gave a color of its own. It used to light up in the theme's highlight color.
- Piano roll look: the pitch line can have a color of your own (Curve color → Your own), and Note opacity makes every note see-through.
- The Default theme is now plain gray, one color top to bottom, without glow.
- A more modern piano roll: rounded keys shaped like a real keyboard's, round corners, a lighter grid and a playhead with a wedge on top. Colors stay the same.
- Match the file's editor is off unless you switch it on: the theme you picked stays.
- Synthesizer V Studio 2 projects, and the Studio 2 plugin, draw their pitch line as UtaViewer does: the notes with your Pitch Controls and vibrato, joined by a short ramp. (Studio 2 keeps no AI pitch in the project.)
- VOCALOID projects (.vsqx, .vsq, .vpr, .vprx) draw their pitch line the same way: each note with its pitch bend, pencil-drawn pitch and vibrato, joined by a short ramp.
- The desktop app has a top bar of its own instead of the system's title bar: the app's name and the song or project that is open, in the app's colors. On Windows its minimize, maximize and close buttons are the app's own too, in the same colors. Dragging the bar to a screen edge, double-clicking it and Win+Z still snap the window as before. Full screen hides the bar. The other windows the app opens with a page of their own, such as the Dreamtonics sign-in window, have the same bar.
- Windows: plugin windows open in a frame of the app's own (the plugin's name, its track, Dock ▾ and Close) instead of a plain system window.
- Windows: dock plugins into the player as in Roblox Studio or FL Studio. Drag a plugin window by its top strip over the player: drop targets appear at each edge of the space beside the controls, in its middle, and on plugins already docked, and the one under the mouse shows exactly where the plugin will go. They show on top of everything: docked plugins and the one you drag stay visible. Dock on the left, right, top or bottom, or fill the whole space; drop onto a docked plugin to add it as a tab. Drag a docked plugin's strip or tab away to pull it out (and drop it somewhere else in the same drag), drag the edge between a docked plugin and the piano roll to resize it, and double-click a strip to dock it again or pop it out. Dock ▾ does all of it from a menu. Projects remember where every plugin was docked, its tabs and sizes.
- Windows: VOCALOID7's own editor window now opens inside the app's plugin frame (or docked in the player), and its small plugin panel stays hidden. Closing the frame hides the editor; it is never closed.
- Edit the vocals right in the player: the piano roll has an Edit button. Move, stretch, draw and delete notes, type lyrics (double-click a note; Tab goes to the next one) or spread a whole phrase over the selected notes, set phonemes, draw the pitch with the Pitch pen, draw each singer's parameters in the Parameters lane (loudness, tension, breathiness and the rest), and set each note's vibrato and other values in Properties. Snap to the grid, copy and paste, undo and redo, and keyboard shortcuts for all of it.
- It works with Synthesizer V Studio 2 and Studio 1, VOCALOID7 and VoiSona on their tracks: the singer stays in the background (no window needed) and sings your changes — written into it a moment after you stop, or when you pause if the song is playing. Changes you make in the singer's own window are never overwritten.
- A score with no singer can be edited too, and saved with Save edited score… as a Synthesizer V project.
- The vocal editor looks and works like Synthesizer V Studio 2: its dark piano roll with notes in the track color and the lyrics inside, the thin pitch line, the four modes (Note Editing Alt+1, Note Creation Alt+2, Pitch Control Points Alt+3, Pitch Control Curves Alt+4), its keyboard shortcuts (Ctrl+D duplicate, Ctrl+L insert lyrics, Ctrl+G snap to grid, Ctrl+T transpose, ↑↓ and Ctrl+↑↓ to shift notes, Tab / Ctrl+Tab for the next / previous note, and more), its mouse (the wheel scrolls up and down, Shift+wheel sideways, Ctrl+wheel zooms, the middle button drags the view; Ctrl, Shift, Alt while dragging a note as in Studio 2), its right-click menus, the parameter panel with two parameters at once and its tools, and a status bar with the mouse hints for what is under the pointer.
- Side panels like Synthesizer V Studio 2: an icon bar at the right of the editor opens Voice (the voice selector, version, language and consonants, unison, vocal modes, parameters, tuning, scale), Notes (Ctrl+B: singing or rap, vibrato, expression, language, phonemes, mute and detune for the selected notes), Effects, Render, Product Manager (your Dreamtonics account) and Settings. The column can be widened by its edge.
- One editor for every singer: Synthesizer V Studio 2 and Studio 1, VOCALOID7, VoiSona and plain scores are edited the same way, with the same names in every panel (shared parameters like loudness, breathiness and gender first, each singer's own after). What a singer can't do is shown grayed with the reason, such as "VOCALOID7 has no vocal modes: it has styles". Lyrics' special words ("-", "+", "br", a leading apostrophe, "." for phonemes) work for each singer, and muted notes stay muted when a part moves between singers.
- No project file needed: Add track → New vocal track… lists every voice installed on your computer for Synthesizer V Studio 2 and Studio 1, VOCALOID7 and VoiSona, with their pictures, a search box and a language filter. Pick one and you get a singer track with an empty project for that voice, opened in the piano roll's Edit mode, ready to draw. The singer works in the background: its own window (VOCALOID7's editor too) stays closed until you open it. Synthesizer V Studio 2 voices come from your Dreamtonics account: until you sign in, the list shows "Sign in to Dreamtonics to see your Synthesizer V Studio 2 voices" instead of them. You sign in on Dreamtonics' own page in a window of the app's; the app keeps only the list of your voices, reads it again by itself each time it starts (without opening a window), and Forget removes it and the sign-in. A voice on a free trial shows how long it has left ("Free trial · 3 days left"), and one whose trial has ended is marked "Trial expired" and can’t be picked. Voices of the store that aren't yours wait behind "Show more". (OpenUtau, UTAU, CeVIO and NEUTRINO voices can't sing in the background, so they aren't offered.)
- Change voice… on a singer track, or in the editor's Voice panel: switch the track to any other installed voice. Within the same app only the voice changes. To a voice of another app, the notes, lyrics, pitch and the settings that have a counterpart move over and the track's singer is swapped; the track keeps its name, volume, pan, color and effects.
- Every vocal track in one editor: a strip under the toolbar lists them all (the voice's picture and name, its app, the track's mute and solo), and the other tracks' notes show faintly behind the one you edit; double-click one to switch to it. + Part adds an empty part to a score.
- The Voice panel (K) shows the part's voice and its own settings: Synthesizer V's voice sliders, vocal modes and language; VOCALOID7's style, voice type, singing skill, voice color, robot voice and breath; VoiSona's global settings and emotions.
- Settings are now the same for every song: opening a project no longer changes them. A project keeps only its own look: Tab colors, the track colors, Karaoke style, Lyrics font, Lyrics weight, Italic lyrics, the piano roll Theme, note colors and Note opacity (and, as before, what lines its files up).
- Projects → Save all settings: on, the project keeps every setting, and opening it puts them all back. Projects saved before this update bring back only their own look.

## 1.0.28
<!-- date: 2026-12-06T17:06 -->
- Save the video…: the piano roll, lyrics and song as a video (16:9, 9:16, 1:1 or 4:3, up to 4K at 60 fps, a start and end, green screen, or see-through as a .mov for video editors), one project or several in a row. In Projects and on the All tracks card.
- A new piano roll, like UtaViewer's: piano keys, rows and grid, notes with their words inside, and each part's real pitch curve from the file. Editor and color themes, and settings for the curve, glow, effects and view in Settings → Score → Piano roll look. It replaces Piano roll style.
- Hide the piano roll: just the notes, over a video or picture. By default it hides by itself while one shows.
- With just a score loaded, no audio needed: play it, scroll over the roll, use the arrow keys or the progress bar to move through it (silent, unless the guide synth sings it).
- NEUTRINO projects: add a zip of the project folder.
- Import tracks… adds parts of another score file to the loaded one.
- Lyrics: .lrc files, a second line (romaji or your own), Edit the lyrics…, karaoke and text styles.
- Portraits: a picture of each singer behind the notes.
- Loop a section: Shift-drag on the progress bar, or press [ and ].
- UTAU lyrics show only the sung syllable.
- The app now uses American spelling (color, gray, center).
- Background mode with shuffle and repeat: "Next:" is always the song that plays next, each new round starts with any song, and ⏮ on a round's first song goes back to the one before.
- Mac: ⏮ and ⏭ in the Dynamic Island move one song, not two, and its 10-second buttons no longer show grayed out after the app opens.

## 1.0.27
<!-- date: 2026-12-06T01:28 -->
- Mac: the Dynamic Island now shows the player the way it shows Apple Music or music in Safari, in macOS's own Now Playing look: the song's cover and name, a waveform that moves with the sound, the time bar, and play / pause. The buttons beside play / pause jump 10 seconds back or forward, or go to the song before or after while background mode's playlist plays. Control Center shows it too.
- The Dynamic Island switch in Settings is gone: macOS shows Now Playing for any app that plays.

## 1.0.26
<!-- date: 2026-12-06T00:05 -->
- With one track, its play button now pauses the song, just like Space. Before, it only silenced the track while the song went on, which the M button already does.
- With two tracks or more, the tracks no longer have their own play buttons: the one on All tracks plays and pauses the song.
- Several .ust files dragged in from File Explorer could all say "it has no notes", although the same files added with + were fine. Dragged-in score and lyrics files are now read again from disk when they arrive empty.

## 1.0.25
<!-- date: 2026-12-05T23:19 -->
- Each track now has M (mute) and S (solo) buttons, as in a DAW. Solo one or more tracks and only those are heard.
- Each track has a Pan knob beside M and S: drag it up or down, scroll over it, or use the arrow keys to put the track more to the left or the right. Double-click puts it back in the middle. Projects keep it.
- Save the mix…: one WAV file of what your tracks sound like together, with their volumes, M and S, Pan, places and loops. It's on the All tracks card and in Projects. Effects from plugins aren't in it yet.
- Background mode keeps several playlists: choose the one it plays from the list over the songs, start a new one, rename it or delete it. Your playlist so far is kept as "Playlist".
- The song's cover picture (the one inside MP3, M4A and FLAC files, or one of your own in Settings → Video) shows where the video goes when there's no video, in Now Playing, and in the Mac's Dynamic Island.
- Mac, macOS 27.3 or later: the song that plays shows in the Dynamic Island, drawn by macOS itself (in the menu bar on a Mac without one): its cover at the left, its name, the line under it, and a time bar in the cover's color with the time played and the time left. Click it to open the player. Settings → Dynamic Island turns it off.
- Open in… has OpenUtau: your score is saved as an OpenUtau project (.ustx; a .ustx score as it is) and the app waits for OpenUtau. Open the file in OpenUtau, then connect with Tools → DAW Integration…: its singing comes back as tracks, as with Link with OpenUtau. OpenUtau can only send its song to the app, not take one, so the file is the way in.

## 1.0.24
<!-- date: 2026-12-02T23:06 -->
better

## 1.0.23
<!-- date: 2026-12-01T05:58 -->
- New in Settings → Playback: When playback stops. Stay where it stopped, go back to the start, or go back to where you pressed Play. It works for the play button, Space, a plugin's own Stop and the end of the song. The Stop button still goes back to the start.
- Plugin playheads now glide smoothly while the song plays and stay closer to the sound (about 0.1 s ahead, where it could be 0.4 s). When the song moves while it's paused (also by When playback stops, a drag, or a scroll over the piano roll), Synthesizer V's own playhead follows at once, as VoiSona's and VOCALOID7's already did.
- Plugin sound no longer waits on the app's window: dragging, scrolling or a busy moment no longer leaves holes in it or pushes the plugins' playheads further ahead.
- A click on the progress bar while the song plays now jumps once, not twice, and a click in Synthesizer V's own ruler right after a move in the app is no longer lost.
- Synthesizer V Studio Plugin (Studio 1 Pro, 1.11.2 or later) is now linked like Synthesizer V Studio 2 Plugin: its own Play, Stop, ruler and playhead move the song, and it gets a Tempo box.

## 1.0.22
<!-- date: 2026-11-30T20:23 -->
- Your score now has its own card at the top of the tracks: its name, what it is, how long, and Open in… right there. No more trips to Settings.
- When the score is open in a plugin, the card says which track has it and shows its window with one click.
- Open in… with VOCALOID7 now finds every VOCALOID voice on your computer, also VOCALOID6 and VOCALOID4 voices, without using the registry. A VOCALOID file that names one of your voices keeps it.

## 1.0.21
<!-- date: 2026-11-30T02:23 -->
added cool

## 1.0.20
<!-- date: 2026-11-21T14:34 -->
<!-- picture: changelog/1.0.20/staten-island-tech-femboy-estimate-infog-2.png | new AM update? -->
new plugins update lol: make cool stuff

## 1.0.19
<!-- date: 2026-11-19T21:42 -->
- Pet editor, Layers: a new switch, Show the Missing area, hides the red stripes over what other parts hide, so you can see what you draw. Press H to hide them or show them again; the Bucket still fills a hidden piece in one click.
-free popeyes
  <!-- picture: changelog/1.0.19/chatgpt-image-jun-27-2026-12-02-40-am.png |  -->

## 1.0.18
<!-- date: 2026-11-18T02:01 -->
- Pet editor, Cut: a piece's chip (Upper arm, Forearm and hand, Thigh, Shin and foot) now also paints the hidden part of its arm or leg: what you painted in Layers where other parts hide it, and its striped Missing area. You decide which piece it goes into; nothing else of the pet changes.
- Pet editor, Cut: when a piece's brush goes over nothing of its arm or leg, the line under the picture just says so.
- A second kind of hair, Close hair, for a bob or the hair over the head: paint it in Cut with its own chip. It goes with the head and springs a little behind it, only squashing and stretching, and never comes off. Nothing becomes close hair unless you paint it.
- Pet editor, 3D: Close hair, under Head, sets how much it lags and squashes. Layers has a row for it above the Head. A pet with close hair needs this version or a newer one.

## 1.0.17
<!-- date: 2026-11-17T23:51 -->
- Idle pets say goodbye: switching Idle mode off, pressing Stop or a song ending makes them sink away instead of popping off the screen.
- Pets bump into the sides of windows: they can't pass through them, and a window you move into a pet pushes it along.
- New setting, Inertia on windows (Background mode → Desktop pet): a pet on a window you move lags, slides and catches up, and can slide off one you pull away fast. Off unless you turn it up.
- Explanations are behind a small "i" in Settings, the player and the pet editor.
- Clothing no longer goes up with a raised arm: a layer hung from the body moves only with the body and the legs.
- Pet editor: animations have a tab of their own, Animations, with your own animations and the dances. The puppet stays beside every tab, and Animation under it chooses what it plays.
- Pet editor, Cut: a piece's chip shows that arm or leg alone, hidden parts and all, and while you move a point you see the parts it cuts.
- Pet editor, Hands and legs: Start from the picture copies the arm or leg as it is cut out, with what you painted where other parts hide it.
- Pet editor, Face: paint past an eye's or the mouth's box and the box grows to hold it.
- Pet editor, 3D: your clothing layers are listed there too, with the same How it moves settings.

## 1.0.16
<!-- date: 2026-11-17T00:45 -->
- Idle mode and background mode no longer run together: while Idle mode is on, Start background mode is grayed and says why, and while background mode plays, Idle mode can't be switched on.
- A song you ask an idle pet for shows its name and a stop button only on the little controls, and the player says "A pet is singing".
- The words on the piano roll's notes never sit on a dark box, in background mode too.
- Pet editor, Cut: every piece of an arm and a leg has its own chip (Upper arm, Forearm and hand, Thigh, Shin and foot), so you decide exactly where a limb is cut. It still bends at its point.
- Pet editor, Cut: a Hair in front chip for a fringe, drawn over the eyes and the mouth.
- Pet editor: Show the points shows every point with its name, and the face and hand boxes, while you paint.
- Pets can wear clothing that moves. In Cut, New clothing layer… gives a piece of clothing its own chip: paint over it, and on the pet it lags, sways, stretches over a lifted leg and settles back to how you drew it. Up to 32 layers.
- How it moves (beside the puppet) sets what each layer hangs from, what it is in front of or behind, and how it swings, how heavy and stiff it is, how far it stretches and flutters. Shake it gives the pet a push to watch it.
- Layers: each clothing layer has a row of its own. Where it covered the body, the body has a striped Missing area to paint; nothing is filled in for you. A pet with clothing layers needs this version or a newer one.

## 1.0.15
<!-- date: 2026-11-16T02:44 -->
- Pets can wink: in your own animations a key pose says what the left eye and the right eye show, each by itself (Wink left, Wink right in the pose editor). Pets you made before can wink too.
- Pet editor, Face: each eye can have pictures of its own, as many as you need (New picture…). Paint one, start from your picture, bring in a file, or copy it mirrored to the other eye.
- Pet editor, new tab Hands and legs: a box on each hand, and other pictures for each hand and each leg (the whole leg, or its lower piece). A key pose chooses which one shows.
- Every such picture is placed by dragging: move it, size it, turn it, mirror it, put it in front or behind. A pet with pictures of its own needs this version or a newer one to open.
- The player now reads every VOCALOID project file, from VOCALOID1 to VOCALOID7 (.mid, .vsq, .vsqx, .vpr, .vprx): its notes, words, singers and tempo.
- More kinds of song file: MusicXML (.musicxml, .xml, .mxl), Synthesizer V's first editor (.s5p), Piapro Studio (.ppsf, the newer kind) and UtaFormatix (.ufdata).
- When a song file can't be read, the player says why if it knows.
- Voicebank pictures finds VOCALOID7's voices.

## 1.0.14
<!-- date: 2026-11-15T23:30 -->
- The update popup shows What's new the way the What's new page does: each version with the day it came out, its points and its pictures (click a picture to see it large). You see it from the update after this one: the popup is drawn by the version you already have.

## 1.0.13
<!-- date: 2026-11-15T23:00 -->
- Lyrics from a text file: add a .txt with the song's words along with its score, and the lyrics, the notes and the pets' bubbles show the file's words in time with the notes. Lines it can't match for sure keep the score's words, and it says which (Settings → Score).
- Scrolling over the lyrics or the piano roll now moves through the song in the Full screen layout too (not while the window itself is fullscreen).
- Desktop pets no longer dance by themselves: Dance while singing is Off unless you choose My own dances or Made for me (automatic).
- Make your own dances in the pet editor (Dances): line up ready-made moves and your own animations by beats, or place moves on a timeline for one song.
- Idle mode: chosen pets stay on your taskbar with no song. Click one to pick a song it sings in; after it, they are idle again.
- A pet's speech bubble goes with it when it hops, lands or jumps.
- Variety (Desktop pet settings): no fall, landing, hop or wave is quite like the last. 0% is as before.
- Pet editor, Face: double-click an eye's box or the mouth's to paint that face picture there. A painted shut or smiling eye covers the open eye fully and changes nothing outside its box.
- The scared (>_<) face can be your own: paint Scared eyes and a Scared mouth, or set the lines' color and thickness.
- Pet editor: the brush's ring is exact now. Everything inside it is painted or rubbed out fully, at any size or speed, also on an arm or leg you straightened.
- Pet editor, Layers: Clothes in front of your paint has a switch for each arm. Off, nothing is drawn over your paint.
- Pet editor: an arm or leg your picture hides can be opened in Layers and painted.

## 1.0.12
<!-- date: 2026-11-14T20:58 -->
- In the lyrics bar (Settings → Score → Layout: Bar), scroll over the lyrics or the piano roll to go back or forward in the song: down or right is later, Shift goes 5 times as far. Not in the Full screen layout, fullscreen or background mode.
- Desktop pets dance while they sing a song with a score: a long dance each, on the song's beat, calm in the verses, bigger in the choruses (the same moves each time), punchier where the words come fast, a jump into each chorus, a pose held on a long note, an arm up on a high one, and a bow together at the end. Every other pet dances it mirrored, and their legs stay straight. Settings → Background mode → Dance while singing: Gentle or Lively.
  <!-- picture: changelog/1.0.12/dance.gif | Dancing into a chorus -->
- Desktop pets: picked up with the mouse, a pet holds on to your pointer by one hand and hangs from that arm, legs dangling, with a scared (>_<) face until you let go. Carry a pet: Like a doll (as before) brings back the old way, and Scared face when carried is a switch of its own.
  <!-- picture: changelog/1.0.12/carried.gif | 1.0.11 on the left, 1.0.12 on the right -->
- Desktop pets: a singer whose words have "view" in them sings again (it stood silent).
- Pet editor: Hidden parts is gone. Layers shows your picture part by part: click a part to paint it alone, its own pixels too; what other parts hide of it, its Missing area, is striped. Nothing is filled in for you any more, and a bent arm or leg can be straightened.
- Pet editor: a new picture asks: Cut it out for me, or I'll do it myself. Cut's brush colors outlines and the picture's edge, follows the mouse and doesn't lag; its Bucket takes an arm's soft edge with it. Carried shows the carry you chose.

## 1.0.11
<!-- date: 2026-11-14T11:25 -->
- Pet editor: the body under an arm in front is filled in from its own colors and lines: no more streaks when the arm moves.
- Pet editor: an arm can go behind the clothes (Hidden parts, "This arm goes behind the clothes"): the skirt or apron covers it, and the part you can't see is drawn in to paint over (your other arm, mirrored, if it is held alike). Hidden parts now lists what the picture hides, one job at a time.
  <!-- picture: changelog/1.0.11/arms.gif | 1.0.10 on the left, 1.0.11 on the right -->
- Pet editor: a new 3D tab sets how each piece of the body turns: the head and what is on it, the body, each arm and leg and the piece under it.
- Desktop pets: a singer on a window comes down a split second after the window closes, is minimized or is covered. One let go over a window drops onto it with a bounce, as onto the taskbar.
- Pet editor: legs have a knee. In the pose editor, drag a foot to bend its knee. Only your own animations bend a knee.
  <!-- picture: changelog/1.0.11/knee.png | A knee bent in poses of your own -->
- Background mode: Previous and Next have the player's own icons, not emoji.
- Pet editor: a finished pet can be painted in its new Paint tab.
- Pet editor: every place that paints has Brush, Line, Bucket and Picker.
- Desktop pets no longer walk about. The settings "Singers with nothing to sing wander" and "Takes steps as it wanders", and Faces right / Faces left on the cards, are gone.
- Pet editor: Watch the tutorial plays a short film of the steps.
- Pet editor: Save for later keeps a pet you haven't finished without giving it to a singer: it waits under Pets you're working on, or in a .petdraft file.
- A pet with an arm behind the clothes is a version 3 pet sheet: versions before 1.0.11 won't open it.

## 1.0.10
<!-- date: 2026-11-13T20:41 -->
- Desktop pets come up from the taskbar. One you left on a window comes up below it and hops on, instead of appearing mid-screen. Changing Character size mid-song leaves everyone where they stand.
  <!-- picture: changelog/1.0.10/hop-onto-window.gif | 1.0.9 on the left, 1.0.10 on the right -->
- Desktop pets: a singer stays on its window when that window is missing for a moment, or you open the player's window.
- Desktop pets: new setting Gravity (off at first): a singer with nothing under its feet falls onto the next window below or the taskbar.
- Desktop pets: overlapping singers step apart wherever they stand, on a low window or in mid-air.
- Settings: the "i" is smaller and stays beside what it explains. Popups have the side panel's thin scrollbar.
- Pet editor: a cleaner cut (a strap or name tag by the shoulder stays on the body), a steady brush size, and Stay inside the lines stops the brush at the drawn lines. Undo takes back anything.
  <!-- picture: changelog/1.0.10/cleaner-cut.png | The straps and the name tag stay on the body -->
- Pet editor: new tabs. Hidden parts: paint what an arm or leg covers. Face: your own eye and mouth pictures, and eyebrows that move. Layers: which part is in front.
- Pet editor: Edit poses… and New animation… open a pose editor: drag hands, elbows, feet, head and chest into key poses on a timeline. Standing's Breathing and Swaying bars are gone.
  <!-- picture: changelog/1.0.10/own-animation.gif | Its own animation (right): a pose, then a hop -->
- Animated pets stand as if in a room: a shadow under the feet, the head turns, the body twists, arms and legs come towards you. Depth in the pet editor turns each down.
- What's new… in Settings: every version on a page of its own, with pictures.

## 1.0.9
<!-- date: 2026-11-12T02:00 -->
- Animated pets…: Open a singer's picture… lists every singer you have given a picture, in the playlist or not. Press one to make a pet from its picture, or to set the animations of a singer that is already animated. Use for this singer then gives the pet back to that singer.

## 1.0.8
<!-- date: 2026-11-12T00:12 -->
- Pet sheets: a puppet's knees never bend. Its legs stay straight and swing from the hips when it walks, hops, sings, is carried or lands; a hop starts with a squash instead of a crouch.
- Animated pets… is now a pet editor: choose one picture of a character standing, seen from the front, and it is cut into a puppet that sings, blinks, walks and hops. Drag its points and paint its parts where the cut isn't right, watch each animation play, then use it for a singer or save it as a .petsheet.png.
- Each animation of a pet has its own settings in the editor: how much it breathes and sways, how it sings and walks, how high it hops, which arm waves and how fast, how heavy it is when carried, how it falls and lands, and how often it blinks.
- Characters…: a singer whose picture is a pet sheet has Edit…, which opens its pet in the editor. The settings that were in Animated pets… are behind Puppet settings… there.

## 1.0.7
<!-- date: 2026-11-11T20:02 -->
- Pet sheets: a puppet you carry has weight now. It swings less and hangs still sooner, its arms and legs no longer spin when you pick it up, pull it down fast or shake it, and a small pet is as heavy as a medium one.
- Pet sheets: let go just above the taskbar, a puppet simply drops instead of flailing, and a landing no longer bends its knees.
- Desktop pets: a pet you catch while it is falling stays under the pointer instead of jumping as the drag begins.

## 1.0.6
<!-- date: 2026-11-11T11:34 -->
- Video in step by timing: on a computer, after play or a seek the video waits at its place and starts as the sound reaches your speakers, instead of being sped up or slowed down afterwards to catch up.
- For smoother video, 4K most of all: when the player looks at the video for the controls' colors and for black bars, it now asks to keep that on the graphics card, and the color tint no longer restyles the whole page. Graphics quality on Auto steps down to Light when a video keeps dropping frames.
- Bluetooth headphones: how late the sound device plays is allowed for by itself. When the device changes, the song stops for a moment and goes on timed for the new one; with no device left it pauses, and carries on if one is connected in the next 5 minutes.
- Only with Audio engine set to Standard: a Speaker delay set before is put back to 0 once; Sync can put it back.
- Desktop pets: a singer standing on a window stays on it while you drag the window, and nobody steps aside while you carry a singer.
- Desktop pets: a wandering singer faces the way it walks; Characters… has Faces right / Faces left for each picture.
- Desktop pets: a singer that sings two lines at once is two pets. "How many pets" has a third choice, "One singer", who sings every line.
- Pet sheets: a singer's picture can be a puppet whose mouth follows the words, and that blinks, walks, swings from the mouse and hops. "Pet sheet kit…" in Characters… has a template, a sample and a guide; "Animated pets…" has their settings.
- Every explanation, in every view, panel and dialog, now sits behind a small "i": rest the mouse on the setting, tap the "i", or Tab to it.

## 1.0.5
<!-- date: 2026-11-11T00:07 -->
- The update popup now shows what's new in the version on offer, and in any versions you skipped.

## 1.0.4
<!-- date: 2026-11-10T23:45 -->
- Desktop pets: drag a singer anywhere on the screen, and let go on the top edge of a window to stand it there.
- Desktop pets: singers with nothing to sing wander, singers that overlap move apart, and speech bubbles come back down once there's room.
- Desktop pets: "As few pets as possible" lets singers who never sing at the same time share one pet. The pets' controls sit at the top middle of the screen.
- Characters…: "Voicebank pictures" gives each singer the picture from its voicebank, if that voicebank is installed on this computer. The list goes song by song, and Ctrl or Shift selects several cards to change together.
- Sync: each row has one step button (1, 0.1 or 0.01 s) with − and +, instead of six buttons.
- Playlist: drag songs to reorder them. Projects: "Export current…" saves what's loaded right now. Settings: "Remove all files" takes the files away and keeps every setting.

## 1.0.3
<!-- date: 2026-11-10T00:11 -->
- Desktop pets: up to 100 singers on screen (it was 6).

## 1.0.2
<!-- date: 2026-11-09T05:55 -->
- A Sync area: move the audio, each track, the video and the score earlier or later on one timeline.
- Characters…: the playlist's singers and their pictures, to look over before the pets start.

## 1.0.1
<!-- date: 2026-11-08T19:55 -->
- Updates arrive as an installer: a popup at the start offers them, and Settings has Check for updates.
