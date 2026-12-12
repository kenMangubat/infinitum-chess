# AGENTS.md — Chess Infinitum Development Rules

## 1. Rule Accuracy and Zero Guesswork

- Always read `rules-reference.md` and `infinitum-boardv1.png` before implementing or modifying any Chess Infinitum functionality.
- Treat these files as the primary project references.
- Never automatically apply standard 8×8 chess or FIDE rules to Chess Infinitum.
- Never silently invent, modify, or assume unverified Chess Infinitum mechanics.
- Clearly distinguish officially verified rules from historical descriptions, secondary sources, and assumptions.
- Any provisional behavior must be isolated behind an explicit configuration flag that is disabled by default.
- All provisional implementations must contain an `// UNVERIFIED:` comment explaining the uncertainty.
- Ask for clarification when conflicting or incomplete rules materially affect implementation.
- Never sacrifice rule accuracy for implementation convenience.
- Never claim that a rule is officially verified without supporting evidence.

## 2. Strict Project Scope

This project is exclusively a Chess Infinitum training and analysis platform.

The two primary game modes are:

- Analysis Mode
- Play Against Computer

Supporting features may include:

- Board editor
- Position evaluation
- Engine analysis
- Best move recommendations
- Move history
- Game review
- Adjustable bot difficulty
- Local game storage
- Game import and export
- Board and piece customization

The following features are strictly outside the project scope:

- Online multiplayer
- Matchmaking
- User accounts
- Authentication
- Player profiles
- Online rating systems
- Leaderboards
- Chat systems
- Social networking
- Multiplayer tournaments
- Unnecessary backend services
- Unnecessary databases

Do not introduce features outside the approved project scope without explicit permission.

Prefer simplicity, performance, local execution, and maintainability over unnecessary complexity.

## 3. Clean Architecture and Separation of Responsibilities

Maintain strict separation between game rules, engine logic, and the user interface.

### Rules — `src/rules/`

This directory is the single source of truth for Chess Infinitum mechanics.

Responsibilities include:

- Board geometry
- Starting position
- Piece movement
- Legal move generation
- Wizard mechanics
- Infinitum square mechanics
- Capture restrictions
- Pawn movement
- Promotion
- Castling
- Game-state validation
- Win and draw conditions

Game rules must never be duplicated in UI components or engine search implementations.

### Engine — `src/engine/`

Responsibilities include:

- Position evaluation
- Search algorithms
- Move ordering
- Engine optimization
- Best move calculation
- Principal variations
- Computer difficulty
- Transposition tables
- Engine communication

The engine must consume the centralized rules implementation rather than recreating its own version of the game rules.

Computationally expensive engine operations must execute outside the main UI thread using Web Workers or an equivalent approved solution.

### User Interface — `src/ui/`

Responsibilities include:

- Board rendering
- Piece rendering
- User interactions
- Drag-and-drop
- Move animations
- Analysis panels
- Evaluation bars
- Move history
- Game controls
- Settings
- Responsive layouts

The UI must display and interact with game state without independently implementing game rules.

### General Architecture Principles

- Maintain a single source of truth for every responsibility.
- Avoid circular dependencies.
- Avoid unnecessary abstraction.
- Keep modules focused and maintainable.
- Reuse existing utilities and components.
- Never mix presentation, game rules, and search algorithms unnecessarily.

## 4. UI and Visual Consistency

The application must maintain a professional, modern, minimalist chess interface inspired by Chess.com and Lichess.

Visual requirements:

- Clean 2D chessboard.
- Accurate 92-square Chess Infinitum board geometry.
- Exact officially verified starting position.
- Clearly distinguishable Infinitum zones.
- Consistent chess piece proportions.
- High-quality, properly licensed chess piece assets.
- A distinctive Wizard piece that matches the visual style of the other pieces.
- Consistent colors, typography, spacing, and component styling.
- Responsive layouts.
- Smooth and functional interactions.
- Clear legal move indicators.
- Readable board coordinates.

Do not alter the official board geometry for aesthetic convenience.

Avoid:

- Unnecessary gradients.
- Excessive animations.
- Excessive shadows.
- Decorative elements that interfere with gameplay.
- Inconsistent piece styles.
- AI-generated board graphics as substitutes for accurately rendered board geometry.
- Unrequested visual redesigns.

Prioritize usability, accuracy, and visual consistency.

### 4.1. Approved Chess Piece Design (Locked)

The project owner has approved the current chess piece design as final. All AI agents must preserve it across every board, preview, and game mode.

- Keep the 12 Cburnett SVGs in `assets/pieces/` and both custom Wizards in `assets/pieces/infinitum.svg` unchanged. Never edit, regenerate, replace, delete, or substitute these assets.
- Preserve the current silhouettes, colors, outlines, proportions, and centered sizing at 96% of each square. Never use CSS, filters, overlays, or rendering code to restyle the pieces.
- Responsive board scaling, movement, and board flipping must preserve the approved design.
- This rule takes precedence over general UI redesign, theme, and piece customization requests. Only a direct, explicit instruction from the project owner to change the approved piece design may lift this restriction.

## 5. Strict Change Discipline

Before modifying the project:

1. Inspect the existing project structure.
2. Read relevant existing files.
3. Identify existing implementations that can be reused.
4. Understand the affected functionality.
5. Determine the smallest appropriate change.

During development:

- Modify only files relevant to the current task.
- Never perform unrequested refactoring.
- Never reorganize directories without explicit approval.
- Never rename existing files unnecessarily.
- Never replace functioning implementations without justification.
- Never change unrelated functionality.
- Never install dependencies without explicit approval.
- Never introduce unnecessary frameworks or libraries.
- Never modify global development settings without permission.
- Never delete existing files without explicit approval.
- Preserve backward compatibility wherever reasonably possible.

After development:

- Test the affected functionality.
- Verify that existing functionality remains operational.
- Add or update relevant automated tests.
- Update relevant existing documentation.
- Clearly communicate changed files and outstanding issues.
- Never claim that a test passed unless it was actually executed successfully.

Every game-rule modification must include appropriate tests under `tests/rules/`.

Documentation must remain synchronized with the implementation.

## 6. Existing File First and No Duplicate Files

Always prioritize modifying an existing relevant file over creating a new file.

Before creating any file, determine whether an existing file already serves the same purpose or contains related functionality.

If an appropriate file exists:

- Extend the existing file.
- Reuse its functions and components.
- Integrate the new functionality into the existing implementation.
- Preserve its existing responsibilities and behavior.

Do not create separate files merely because a new feature is introduced.

### Example

Existing file:

`ken.html`

Purpose: Personal information.

Requested functionality:

Display age information.

Incorrect approach:

- `ken.html`
- `age.html`

Correct approach:

- Extend `ken.html` to include age information.

### Additional Examples

If `src/rules/pawn.ts` already exists, implement new pawn mechanics inside that file rather than creating:

- `pawn-new.ts`
- `pawn-v2.ts`
- `pawn-updated.ts`
- `pawn-fix.ts`

If `src/ui/ChessBoard.tsx` already exists, improve that component instead of creating:

- `NewChessBoard.tsx`
- `ChessBoardV2.tsx`
- `UpdatedChessBoard.tsx`

### Prohibited File Duplication

Do not create:

- Duplicate implementations.
- Redundant components.
- Alternative versions of existing files.
- Unnecessary backup files.
- Temporary replacement files.
- Files with unnecessary `v2`, `new`, `updated`, `final`, `fixed`, or `copy` suffixes.
- Separate documentation files covering the same subject.
- Multiple utilities performing the same responsibility.

A new file is justified only when:

- No suitable existing file exists.
- It represents a genuinely separate architectural responsibility.
- Combining it with an existing file would violate architecture boundaries or significantly reduce maintainability.

If uncertain whether a new file is necessary, ask before creating it.

The objective is not to force everything into one file. The objective is to prevent unnecessary fragmentation, duplication, and file clutter while maintaining clean architecture.

## 7. Strict Root Directory Management

Project root:

`D:\Visual Studio\infinitum-chess`

The only permitted standalone files in the project root by default are:

- `index.html`
- `AGENTS.md`

All other project files must be organized inside their appropriate directories.

### Approved Directory Responsibilities

- `src/` — Application source code.
- `src/rules/` — Chess Infinitum rules.
- `src/engine/` — Engine implementation.
- `src/ui/` — User interface.
- `assets/` — Images, chess pieces, icons, fonts, and other visual assets.
- `docs/` — Documentation, rules references, and technical specifications.
- `tests/` — Automated tests.
- `tests/rules/` — Game-rule tests.
- `tests/engine/` — Engine tests.
- `tests/ui/` — User interface tests.
- `config/` — Configuration files when supported by the development tools.
- `scripts/` — Development and maintenance scripts.
- `dist/` — Generated production builds.

These directories describe approved responsibilities, not a requirement to create every directory immediately.

Reuse existing directories whenever possible.

### Reference File Placement

The intended reference locations are:

- `docs/rules-reference.md`
- `assets/references/infinitum-boardv1.png`

If these files already exist elsewhere, use their current locations. Do not relocate or duplicate them without approval.

### Required Root-Level Exceptions

Some development tools require specific configuration or metadata files to exist at the project root.

Examples include:

- `package.json`
- `package-lock.json`
- `.gitignore`
- `tsconfig.json`
- `vite.config.ts`

Such files may only be introduced when technically necessary and explicitly approved.

Do not relocate mandatory tool configuration files if doing so would break the development environment.

### Root Directory Restrictions

Never create unnecessary root-level:

- JavaScript files.
- TypeScript files.
- CSS files.
- Images.
- Documentation.
- Test files.
- Development scripts.
- Temporary files.
- Backup files.
- Debug logs.
- Experimental implementations.

Do not save project-related files outside `D:\Visual Studio\infinitum-chess` without explicit permission.

All additional files must belong to an appropriate project directory.

Do not automatically restructure an existing project to enforce these rules. Any migration or directory reorganization requires explicit approval.

## 8. Testing and Verification

Testing is mandatory for functionality changes.

Game-rule tests must cover relevant cases involving:

- Board boundaries.
- Non-playable squares.
- Starting positions.
- Normal piece movement.
- Piece captures.
- Movement obstruction.
- Wizard movement.
- Wizard capture restrictions.
- Infinitum square occupancy.
- Infinitum-enhanced movement.
- Pawn movement.
- Promotion.
- Castling.
- Winning conditions.
- Drawing conditions.

Only verified rules may be treated as official expected behavior.

Provisional rules must have separately identified tests.

Engine testing must verify:

- Legal move generation.
- Correct move application.
- Correct move reversal.
- Position consistency.
- Valid engine-generated moves.
- Search termination.
- Evaluation consistency.
- Worker communication.
- Cancellation of outdated calculations.

Never conceal failing tests or unresolved bugs.

Never modify test expectations merely to make an incorrect implementation pass.

## 9. Performance and Stability

- Keep the main UI thread responsive.
- Avoid blocking operations during gameplay.
- Avoid unnecessary re-rendering.
- Avoid redundant engine calculations.
- Avoid uncontrolled background processes.
- Cancel outdated engine searches when the position changes.
- Ensure the engine cannot execute illegal moves.
- Validate positions before analysis.
- Preserve game-state consistency.
- Prefer measured optimization over premature optimization.

Performance improvements must never compromise rules accuracy.

## 10. Documentation Discipline

Maintain relevant documentation inside `docs/`.

Documentation should explain:

- Verified Chess Infinitum rules.
- Unverified mechanics.
- Architecture decisions.
- Engine behavior.
- Important implementation details.
- Known limitations.
- Testing procedures.
- Configuration options.

Update existing documentation instead of creating redundant documentation files.

Do not create a new summary, report, or Markdown file for every completed task unless explicitly requested.

Routine implementation summaries should be provided directly in the conversation.

## 11. Agent Communication and Honesty

- Never pretend to understand a rule that has not been verified.
- Never fabricate sources or technical results.
- Never claim to have inspected a file that was not actually opened.
- Never claim to have executed commands that were not executed.
- Clearly disclose assumptions.
- Clearly disclose unresolved issues.
- Ask before making major architectural decisions.
- Ask before introducing dependencies.
- Ask before destructive changes.
- Ask before expanding project scope.
- Explain significant technical trade-offs.

Minor, clearly authorized implementation decisions may be made independently when they do not violate these project rules.

Avoid unnecessary clarification requests for routine and reversible implementation details.

## 12. Mandatory Development Workflow

For every development task, follow this sequence:

1. Read `AGENTS.md`.
2. Understand the user's request.
3. Inspect the existing project structure.
4. Read relevant existing files.
5. Consult the rules references when game mechanics are involved.
6. Identify reusable implementations.
7. Determine the smallest appropriate change.
8. Request approval for changes that require permission.
9. Implement the requested functionality.
10. Execute relevant tests.
11. Update existing documentation if necessary.
12. Review the changes for unintended modifications.
13. Report the completed work, affected files, test results, and unresolved issues.

## 13. Project Priorities

When making technical decisions, follow this order of priority:

1. Official Chess Infinitum rule accuracy.
2. Correctness and reliability.
3. Strict project scope.
4. Existing architecture and file reuse.
5. Maintainability.
6. Performance.
7. User experience.
8. Visual polish.
9. Development convenience.

Never sacrifice a higher-priority requirement merely to satisfy a lower-priority requirement.

## 14. Final Governing Principle

Build a reliable, professional, efficient, and maintainable Chess Infinitum analysis and computer-play platform.

Keep the project organized.

Reuse existing files.

Avoid unnecessary complexity.

Respect established architecture.

Never invent official game mechanics.

Never introduce unrequested features.

Never make unrelated changes.

Every modification must have a clear purpose and directly contribute to the approved project vision.
