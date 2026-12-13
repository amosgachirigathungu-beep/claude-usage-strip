# Claude usage strip

A small add-on for the Claude desktop app (Code tab). It shows your plan usage beside the message box:

`5h 21% · 2h 59m  |  Week 40% · 6d 3h  |  Fable 25% · 6d 3h`

It refreshes every minute and after each reply, and turns yellow at 75% and red at 90%.

## Install on another Mac

The repository is private, so GitHub must be signed in first:

```bash
gh auth login
gh auth setup-git
```

Then:

```bash
claude plugin marketplace add amosgachirigathungu-beep/claude-usage-strip
claude plugin install plan-usage@my-mods --scope user
```

Start a new session in the Claude desktop app to see the strip.

## Update

```bash
claude plugin marketplace update my-mods
claude plugin update plan-usage@my-mods
```
