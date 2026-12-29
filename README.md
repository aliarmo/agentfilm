# agentfilm

**Turn a Claude Code session into a 40-second pixel-art short.**

![A film made by agentfilm](docs/pelican.gif)

*Above: a real session. 4 agents draw a pelican, blind judges vote, the winner gets one revision.*

Your agents worked for an hour, sent out a dozen subagents, hit a wall and changed course. The log is thousands of lines. agentfilm tells the story: who did what, what broke, how it was fixed, and whether to trust the result.

```bash
npx agentfilm
```

It lists your recent sessions and marks the most eventful one with ★. Press Enter, wait about 2 minutes, and the film opens in your browser. **Save video** downloads it as MP4, in about 4 seconds on our test Mac. Browsers without WebCodecs record it in real time instead, as MP4 or WebM.

[中文说明](README.zh-CN.md)

## Usage

```bash
agentfilm                 # list recent sessions, Enter for the most eventful one
agentfilm 2e8ca5b5        # film one session, the first characters of its id are enough
agentfilm path/to/session.jsonl
agentfilm --lang zh       # captions in Chinese (default: en)
```

You need Node 22.2 or later and [Claude Code](https://claude.com/claude-code), installed and logged in. There are no other dependencies.

## How it works

1. **Read.** The session log becomes a numbered list of events. This runs locally.
2. **Write.** Claude turns the events into 6 to 8 scenes. Every scene must cite its events, and code checks that each number in a caption appears in them.
3. **Paint.** Claude draws props for this story cell by cell. A second model guesses what each one shows; props it cannot recognise are redrawn once, then dropped.
4. **Play.** Everything goes into one HTML file with no external requests.

The closing shot shows every subagent and whether it delivered. Those head counts come from the log.

## Privacy

- Listing and ranking sessions happens on your machine.
- To make a film, a digest of the session is sent to Claude through your own account. Nothing goes anywhere else.
- Common secret formats, email addresses and home directory names are removed first. **This is best effort.** Watch the film before you share it.
- Hide your own words, and links that contain them, with `AGENTFILM_REDACT="acme,project-x"`.
- `index.html` holds only what is drawn. The `.json` files next to it contain session content, so do not share those.

## Cost

About **95k-150k input tokens** (cached ones included) **and 45k-55k output tokens** per film, measured on 4 sessions. Most of it goes into painting the props. Making a film takes about 2 minutes.

## Limits

- Claude Code sessions only.
- The number check catches made-up figures, not every wrong sentence. Compare the film with what you remember.
- A ✓ in the closing shot means a subagent handed back a result, not that the result was good.
- "Most eventful" is a count of subagents, failures and follow-ups. It does not understand the content.
- Developed on macOS. Windows is untested.

## License

MIT
