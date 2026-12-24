#!/bin/sh
# Copyright (c) 2026 lywedo. PolyForm Noncommercial License 1.0.0; see LICENSE.md.
# Sets the PocketCart Game Maker up for a first-time user. Safe to run again: it leaves alone what is already there.
set -eu

here=$(cd -P "$(dirname "$0")" && pwd -P)
shared=$(dirname "$here")
games="$shared/pocketcart-games"
games_repo="https://github.com/lywedo/pocketcart-games"
name=pocketcart-game-maker
skill_folders=".claude/skills .agents/skills .copilot/skills .gemini/skills .cursor/skills .config/opencode/skills"

if [ $# -gt 0 ]; then
  echo "usage: ./install.sh"
  echo "  Checks git and Docker, gets the games repo, links this skill into the skills folders of"
  echo "  the coding agents on this machine, then builds and checks the tools. It takes no options."
  case "$1" in help | -h | --help) exit 0 ;; *) exit 2 ;; esac
fi

stop() {
  echo
  for line in "$@"; do echo "$line"; done
  exit 1
}

echo "Setting up the PocketCart Game Maker"
echo
echo "1. Checking git and Docker"
if ! command -v git >/dev/null 2>&1; then
  case "$(uname -s)" in
    Darwin) how="Run: xcode-select --install" ;;
    *) how="Install it with your system's package manager, for example: sudo apt install git" ;;
  esac
  stop "git is not installed." "$how" "Then run ./install.sh again."
fi
echo "   git is ready."
printf '   '
"$here/pcart" docker || stop "Do what the lines above say, then run ./install.sh again."
if [ "$shared" = "${HOME%/}" ]; then
  echo "   Note: this repo sits directly in your home folder, so its container can see all of that folder."
  echo "   To keep the rest private, move the repo into a folder of its own and run ./install.sh from there."
fi

echo
echo "2. Getting the games repo"
if [ -d "$games/games" ]; then
  echo "   $games is already there."
elif [ -e "$games" ]; then
  stop "$games exists, but it is not the games repo. Move it away, then run ./install.sh again."
else
  git clone --quiet "$games_repo" "$games" ||
    stop "The games repo could not be downloaded. Check the internet connection, then run ./install.sh again."
  echo "   Downloaded to $games"
fi

echo
echo "3. Adding the skill to your coding agents"
found=0
missed=0
for folder in $skill_folders; do
  [ -d "$HOME/$folder" ] || continue
  link="$HOME/$folder/$name"
  if [ ! -e "$link" ] && [ ! -L "$link" ]; then
    if ln -s "$here" "$link"; then
      echo "   Added to ~/$folder"
      found=1
    else
      echo "   Could not add it to ~/$folder. Check that you may write there, then run ./install.sh again."
      missed=1
    fi
  elif [ "$(cd -P "$link" 2>/dev/null && pwd -P)" = "$here" ]; then
    echo "   Already in ~/$folder"
    found=1
  elif [ -L "$link" ] && [ ! -e "$link" ]; then
    echo "   Left alone: ~/$folder/$name is a link to a folder that is gone. Remove that link and run ./install.sh again."
    missed=1
  else
    echo "   Left alone: ~/$folder/$name is something else. If it is an old copy, remove it and run ./install.sh again."
    missed=1
  fi
done
if [ "$found" -eq 0 ] && [ "$missed" -eq 0 ]; then
  echo "   No agent skills folder was found. Make the one your agent reads, then run ./install.sh again:"
  echo "     Claude Code:                     mkdir -p ~/.claude/skills"
  echo "     Codex, Copilot and most others:  mkdir -p ~/.agents/skills"
  echo "   Or start your agent inside $here; it finds the skill there."
fi

echo
echo "4. Getting the tools ready"
"$here/pcart" setup || stop "The tools are not ready yet. Do what the lines above say, then run ./install.sh again."

echo
if [ "$found" -eq 1 ]; then
  echo "All set. Start your coding agent again so that it sees the new skill."
else
  echo "The tools are ready, but no agent has the skill yet; step 3 above says what to do."
  echo "Until then, start your agent inside $here."
fi
echo 'Then just talk to it, in your own words. For example:'
echo '  "Make me a little game about a cat who steals fish."'
echo '  "帮我做一个坦克小游戏"'
