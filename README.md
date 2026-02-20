# ig-mute-v2

Bulk mute (and unmute) Instagram accounts using a real browser — bypasses Instagram's API blocks.

## What it does

- **List** all accounts you follow and see which ones are muted
- **Mute** accounts in bulk (posts + stories)
- **Unmute** accounts in bulk

It opens a real Chrome browser behind the scenes so Instagram can't tell it's automated.

## Requirements

- **Node.js 20+** — download from [nodejs.org](https://nodejs.org)
- A terminal (Terminal on Mac, Command Prompt on Windows)

## Setup (one time)

Open your terminal and run these commands one at a time:

```bash
# 1. Clone this project
git clone https://github.com/bardmyway/ig-mute-v2.git
cd ig-mute-v2

# 2. Install dependencies
npm install

# 3. Install the browser engine
npx playwright install chromium

# 4. Create your config file
cp .env.example .env
```

Now open the `.env` file in any text editor and fill in your Instagram credentials:

```
IG_USERNAME=your_instagram_username
IG_PASSWORD=your_instagram_password
```

Save the file. You're ready to go.

## How to use

### Step 1: Log in

Run this once to log in and save your session:

```bash
node index.js auth-check --mode browser --fresh-login
```

A Chrome window will open, type your credentials, and log you in. If Instagram asks you to verify via SMS/email, complete it in the browser window — the tool will wait.

You should see:
```
AUTH_OK
username=your_username
has_sessionid=true
```

After this, you don't need `--fresh-login` again — your session is saved.

### Step 2: See who you follow and their mute status

```bash
node index.js list --mode browser > mute_data.txt
```

This creates `mute_data.txt` with all your followed accounts. Takes a while if you follow many people (it pauses between requests to avoid Instagram rate limits).

The file looks like this:
```
Username        MutePost    MuteStory
someuser        false       false        ← not muted
anotheruser     true        true         ← muted
```

### Step 3: Mute accounts

**Mute all unmuted accounts:**
```bash
grep 'false.*false' mute_data.txt | cut -f1 | node index.js mute --mode browser
```

**Mute specific accounts:**
```bash
echo "username1
username2
username3" | node index.js mute --mode browser
```

**Preview without actually muting (dry run):**
```bash
grep 'false.*false' mute_data.txt | cut -f1 | node index.js mute --mode browser --dry-run
```

### Step 4: Unmute accounts

**Unmute all muted accounts:**
```bash
grep 'true.*true' mute_data.txt | cut -f1 | node index.js unmute --mode browser
```

**Unmute specific accounts:**
```bash
echo "username1
username2" | node index.js unmute --mode browser
```

## Quick reference

| What you want | Command |
|---|---|
| Log in | `node index.js auth-check --mode browser --fresh-login` |
| Check if logged in | `node index.js auth-check --mode browser` |
| List all followed accounts | `node index.js list --mode browser > mute_data.txt` |
| Mute all unmuted accounts | `grep 'false.*false' mute_data.txt \| cut -f1 \| node index.js mute --mode browser` |
| Unmute all muted accounts | `grep 'true.*true' mute_data.txt \| cut -f1 \| node index.js unmute --mode browser` |
| Dry run (preview only) | Add `--dry-run` to any mute/unmute command |

## Troubleshooting

**"checkpoint_required" error:**
Instagram is blocking automated access. Fix:
1. Open Instagram in your phone/browser normally
2. Complete any security prompts
3. Wait 30-60 minutes
4. Try again with `--mode browser --fresh-login`

**"Login form did not appear":**
Try manual login — you type the password yourself:
```bash
node index.js auth-check --mode browser --manual-login --fresh-login
```

**Session expired:**
Just log in again:
```bash
node index.js auth-check --mode browser --fresh-login
```

## Notes

- This is unofficial and may break if Instagram changes their website
- The tool adds random delays between actions to avoid triggering Instagram's rate limits
- Your credentials are stored only in your local `.env` file — never shared
- Browser session cookies are saved in `.ig-browser-data/` for reuse
