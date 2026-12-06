# Back button and back swipe

One handler decides what Back does: `src/backNav.js` (`createBackHandler`). It is connected in three ways, and all three call the same function:
1. `MainActivity.java` registers an AndroidX back callback and asks the page (`window.__studyosBack()`). This is the way that works on Android 13+, and always on Android 16 (the app targets API 36, where the older back event is no longer delivered).
2. The Capacitor `backButton` event (kept as a second way in).
3. A `studyos-back` window event.
A press that arrives twice within 250 ms counts once.

## What Back does, in order
1. Sign-in page open -> closes it. Sign-up steps -> one step back (`window.__flowBack`). Welcome pages -> one page back.
2. An older full page (Subjects, Flashcards, Grades, Notifications) -> the page you came from.
3. The design screens (`design/engine.js`, `back()`): closes a popup first (chests, status, feed news, profile sheets, Tasks sheets and dialogs, Focus Plus panel, Word Match sheet), then goes one page back (for example Settings sub page -> Settings -> Profile -> Home). If a page has no page before it, the app sends you Home instead of closing.
4. Home with nothing left to close -> the hint "Swipe back again to close the app" for about 2 seconds. Back again in that time closes the app.
If the page cannot answer at all (it is still loading), Android moves the app to the background, as before.

To make a new page go somewhere specific, add it to `backDest()` in `design/engine.js`. To make a new popup close with Back, give it a close button and add it to `ovlBack()`.
