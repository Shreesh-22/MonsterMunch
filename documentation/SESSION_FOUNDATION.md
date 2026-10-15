# Local session foundation

`SessionRepository.ts` separates persistence from the application. `SessionRepository.findByName` and `save` return promises so a future authenticated Supabase adapter can replace `LocalSessionRepository`; no backend is implemented.

The browser stores a versioned envelope at `mmc.sessions.v1`. Each record contains only random internal UUID, display name, checkpoint, tutorialComplete, trainingComplete and lastSavedAt. IDs never appear in the UI or URLs. Records are keyed/updated by internal ID, never by display name. No scores, predictions, item data or personal profile fields are stored. Preferences remain separate in their existing storage.

Names are trimmed and NFC-normalized, limited to 32 characters and reject control characters. Lookup is case-insensitive. Zero matches creates a new adventure at Tutorial. One match offers an explicit **Continue Adventure** or **New Adventure**. Typing a nickname checks for returning progress without creating records. Returning Menu actions replace Play, and the message is Welcome back! Multiple matching names explain the ambiguity and offer another nickname or an explicit new separate adventure; no existing record is arbitrarily selected or merged. Changing the field clears the prior offer. Creating a separate adventure preserves all older records.

Refresh always shows Main Menu and never silently resumes. Tutorial Finish saves Training with tutorialComplete=true and trainingComplete=false. Real training completion must arrive through the guarded future API before later checkpoints can be saved. Resumed completion screens allow Continue based on validated saved completion flags. Only checkpoint, not world position or tutorial page, is restored. An incomplete tutorial restarts on page one.

The local adapter validates record shapes, progression consistency, timestamps and unique internal IDs before reading/writing. Invalid/corrupt storage produces a friendly failure and is not overwritten. Unavailable storage prevents a new saved adventure; failed checkpoint writes retain the current stage and allow retry. No claim of guaranteed durable storage is made: clearing browser data removes progress.

Names are **not secure sign-in or globally unique identity**. Storage is limited to the same browser/device/origin; it provides no cross-device synchronization, authentication or protection against another person using the same browser. Use nicknames. Future Supabase work needs real identity/classroom policy, authorization, collision-safe session association and migration decisions; it must not equate a matching name with verified student identity.

The development-only city skip never calls the repository or updates the active session flags. Thus its saved checkpoint remains Training with trainingComplete=false; refresh/resume returns there. Production has no skip control or registered action.
