# Product

<!-- impeccable:product-schema 1 -->

> Written by an agent from the build brief, with no interview round (subagent run, no question tool). Every line below is inferred from that brief and must be confirmed by the team.

## Platform

web

## Stack

Decided in the brief: Vite + React + TypeScript, Tailwind CSS v4, Supabase (Postgres, Auth, Realtime, Storage), TanStack Query, Pragmatic drag and drop, Tiptap. Static hosting on GitHub Pages under `/gamedev-board/`.

## Users

A small Roblox game-dev team (up to about 20 people): programmers, builders, artists and a lead. They plan and track game tasks together, often several people on the same board at once, on desktop during work sessions and on the phone to check status.

## Product Purpose

A free, Trello-like board app the team owns: workspaces per game, boards, lists, cards with rich detail, realtime sync and presence. Success means the team stops paying for or fighting a generic tool and keeps its whole task flow here.

## Positioning

Free and self-hosted on the team's own Supabase project, with the board interactions people already know from Trello, done more carefully.

## Operating Context

Used in long work sessions next to Roblox Studio, usually in a dark environment. Links to cards are shared in chat (Discord), so a card URL must open the card directly.

## Capabilities and Constraints

- All UI text in Brazilian Portuguese.
- No backend server of our own: everything goes through Supabase with Row Level Security.
- Invite-only: no public sign-up. Site admins create accounts (username + password, no email) and can link a Discord ID; linked people can also sign in with Discord. Workspace owners and admins add existing site users to a workspace.
- Free tier limits apply (storage, realtime connections); attachments capped at 10 MB.

## Brand Commitments

- Name: "Gamedev Board" (working name, inferred from the repository name).
- Dark theme by default, light theme available.
- Calm neutral chrome with one accent color; more polished than Trello, not flashier.

## Evidence on Hand

None. No logo, testimonials or real content exist yet; do not invent any.

## Product Principles

1. Familiar first: board, list and card behavior matches what Trello users expect.
2. The server is the source of truth: permissions and history live in the database, not the client.
3. Fast feedback: moves and edits show instantly and reconcile in the background.
4. Quiet interface: color is reserved for content (labels, covers, due states) and the one accent.
