# Spec Delta

## REMOVED Requirements

### Requirement: A build-time flag gates each experimental capability

**Reason**: The agent tools, the only capability the flag gated, are released.
With nothing flagged the module declares nothing, and a test suite that pins a
flag set of zero is ceremony. The mechanism is in the history
(`add-prerelease-mode`, restored by `add-agent-activity-log`) for the next
capability that needs it.

**Migration**: `VITE_AGENT_TOOLS` is no longer read; a build that sets it is
unaffected. No vault content depends on the flag.

### Requirement: The experimental switch lives on the folder rail

**Reason**: The switch's only capability is released, so the control could not
change anything, and a visible toggle claiming "Experimental features" would be
false. `release-reminders` removed the same control for the same reason.

**Migration**: The rail's bottom group keeps its one control, and the switch's
slot goes. No vault content or navigation depends on the slot.

### Requirement: Experimental mode persists across reloads

**Reason**: Removed with the mode it described.

**Migration**: The `folio.prerelease` browser key is no longer read or written; a
leftover value is harmless and needs no cleanup, the way `release-reminders`
left it.

### Requirement: The effective gate is the flag or the switch

**Reason**: Removed with the mode it described. The agent surface registers
while the app runs; no feature reads a gate.

**Migration**: The registration is unconditional; a browser without a
model-context interface still registers nothing.

### Requirement: The experimental control explains what it enables

**Reason**: Removed with the control it described. With nothing gated there is
nothing to explain.

**Migration**: The popup's markup and its styles go with the control.

### Requirement: Every gated capability is described

**Reason**: Removed with the flags it described. A future capability that ships
behind a flag re-introduces the descriptions with it.

**Migration**: The parity test that held the flag and description sets equal is
deleted with the module.
