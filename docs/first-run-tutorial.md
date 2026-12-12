# First-run orientation

Newly created guest, email and OAuth saves receive `tutorial: "first-operation"`.
Legacy saves with no field are deliberately **not** enrolled, even if they have
not cleared 1-1. No schema migration or balance reset is needed. Linking a guest
keeps the same save/tutorial progress.

## Flow

1. Enter the game → first-operation briefing, not the lobby/map. Start tutorial
   opens the actual 1-1 opening scene, including the existing story decisions.
   An explicit “I know the basics” option saves a skip and opens the lobby.
2. Start 1-1 normally: the server validates access/energy and creates the same
   trusted local-combat checkpoint as any other operation. No per-turn network
   writes or rig timing changes were added.
3. Idle-only Ninette field notes explain targeting/inspect/activate, skill
   energy, guarding, initiative, ultimates, auto and reward saving. Attack is the
   initial inspected command. Successful attack/skill/guard advances relevant
   tips; Previous/Next allow reading at any pace. Tips never gate legal actions,
   cover a command description, or stay up during attacks/counters. Hide tips
   and Pause → Show tutorial tips control their visibility.
4. Server-validated 1-1 reward settlement changes the marker to `debrief` in the
   same atomic save as the real clear/rewards. The normal 200 gems/2,900 credits
   are awarded once, and 1-2 is unlocked. A local victory alone is insufficient.
5. The saved debrief explains the free UR selector, starter gems, recruiting,
   squad training/equipment, missions, guest linking and cross-device saves.
   Choose free UR or Explore saves `complete`. A failed save keeps the debrief
   retryable; reloading does not lose the entitlement or replay the payout.

Reloading before combat reopens the briefing; during combat it restores the
existing local move journal; after settlement it restores the debrief. Retreat
and defeat retain orientation eligibility, without granting rewards or energy
refunds. Skipping does not spend energy/gems or auto-clear 1-1.

All 25 campaign stages and existing story scripts/reward IDs remain intact.
1-1 is a real opening operation with guidance, not a replacement/prologue that
consumes a campaign slot. More campaign content can be added separately without
coupling it to onboarding or resetting old progress.

Unit coverage includes new/legacy saves, skips, retry-safe debrief, no forged
completion, retreat/reload and level-one starter victories across 30 RNG seeds.
Browser coverage walks the entire flow at desktop/mobile sizes, including save
failures, refresh recovery, tip dismissal, local turns, and the free UR handoff;
it also checks short landscape and existing player behavior.
