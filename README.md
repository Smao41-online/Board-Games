# 📖 Story teller

A phone app that reads a board game card out loud in Czech: point the camera at
the rules text, check the transcript, and hear it in the voice you picked.

**Open it:** <https://smao41-online.github.io/Board-Games/storyteller/> in
**Safari** → Share → **Add to Home Screen**.

This branch holds that app and nothing else. The galaxy — the board game
database, its data pipeline and the Galaxy App — lives on its own branches:

| Branch | What is on it |
|---|---|
| `Story_Teller` | **this one** — the Story teller app |
| `Galaxy_App` | the Galaxy App and its disconnected snapshot |
| `claude/board-game-database-solar-9avghh` | the database itself, the data and the workflows |

Everything about the app is in [`storyteller/README.md`](storyteller/README.md),
and the voice setup — including the neural Czech voice that runs inside the
phone — is in [`storyteller/VOICES.md`](storyteller/VOICES.md).
