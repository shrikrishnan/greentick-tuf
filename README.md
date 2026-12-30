# GreenTick for takeUforward

A browser extension (Chrome / Edge, Manifest V3) that pushes your **accepted [takeUforward](https://takeuforward.org) solutions** to a GitHub repository.

GreenTick is a personal project. It is not made by or affiliated with takeUforward.

**Website:** <https://greentick.shrikrishnan.me> · **Demo video (46 s):** <https://youtu.be/fqrfPRkv_TM> · Also available for [Scaler Academy](https://github.com/shrikrishnan/greentick-scaler).

## Quick start

1. Download `greentick-takeuforward-*.zip` from the [latest release](https://github.com/shrikrishnan/greentick-tuf/releases/latest) and unzip it.
2. Open `chrome://extensions` (or `edge://extensions`), turn on **Developer mode**, click **Load unpacked** and pick the unzipped folder.
3. Click the GreenTick icon → settings → **Sign in with GitHub**, approve the code on GitHub, then **Create or connect** your repository.
4. Solve and submit on takeUforward. Every *Accepted* solution lands in your repository.

## What it does

- **Live sync:** when you click **Submit** on a takeUforward problem and the verdict is *Accepted*, the solution is committed to your repository automatically.
- **Sync this problem:** the popup pushes the latest accepted submission of the problem page you are on.
- **Every accepted submission is kept:** a problem solved in more than one way keeps each accepted version under `submissions/`.
- **One commit per solution**, dated when you solved it (author date = accepted time, commit date = sync time), with topics and difficulty in the message.
- **No duplicate commits:** a solution is pushed again only when its code changed.
- **Offline queue:** if GitHub is unreachable, the extension keeps the solution and retries every 5 minutes.
- **Auto index:** the root `README.md` lists all problems in takeUforward order, with difficulty, topic and language counts. `index.json` holds the same data as JSON.

## Repository layout

```
dsa/0001-two-sum/
  Solution.cpp          # the accepted code
  README.md             # problem statement, examples, constraints, difficulty, topics, runtime
  submissions/          # only when there is more than one accepted submission
README.md               # generated index
index.json              # generated index data
```

## Install (unpacked)

1. Clone this repository.
2. Open `chrome://extensions` (or `edge://extensions`), turn on **Developer mode**, click **Load unpacked**, and select the repository folder.
3. Open the extension's **Settings**:
   - **Sign in with GitHub**: copy the code shown, approve it on GitHub, then click **Create or connect**. This creates a `tuf-solutions` repository for you (public unless you tick *Make it private*). The sign-in asks for the `repo` scope, which is needed to create and write a repository; GitHub OAuth apps cannot limit it to one repository.
   - Or, under **Use a personal access token instead**, use a [fine-grained personal access token](https://github.com/settings/personal-access-tokens/new) limited to one repository with **Contents: Read and write**. This gives the extension the least access.

### Maintainer: "Sign in with GitHub"

The OAuth App is registered at <https://github.com/settings/developers> with **Enable Device Flow** ticked and **Expire user access tokens** unticked (refreshing needs a client secret, which an extension cannot keep). Its **Client ID** is in `src/config.js`. The client ID is public; no client secret is used. To run your own copy, register your own app the same way and replace the ID.

## Use

- Solve and submit on takeUforward as usual. A green toast confirms the push.
- Popup → **Sync this problem**: pushes the latest accepted submission of the problem you have open.

## How it works

| Part           | File                | Job                                                                                                                                              |
| -------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Page hook      | `src/page-hook.js`  | Runs in the page at `document_start` and notices the final answer of the site's own `check-submit` polling (`completed: true`).                  |
| Content script | `src/content.js`    | On *Accepted*, re-reads the problem, your submissions and the accepted code from takeUforward's API with your session, then queues the solution. |
| Service worker | `src/background.js` | Queue, de-duplication (SHA-256 of the code), commits through `src/github.js` (Git Data API, one commit for all files).                           |
| Helpers        | `src/paths.js`      | Folder names, file extensions, README, index and commit message generation (unit tested).                                                        |

The code that is pushed always comes from takeUforward's server, not from the page message.

## Privacy

- The extension talks only to `takeuforward.org` (your existing session) and GitHub. There is no backend.
- The GitHub token is stored in `chrome.storage.local` of your browser profile. **Sign out** removes it; revoke the app on GitHub to remove it completely.

## Development

```bash
npm test                         # unit tests (Node 22+, no dependencies)
python scripts/generate_icons.py # re-render icons (needs Pillow)
```

## License

MIT
