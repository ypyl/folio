# Spec Delta

## ADDED Requirements

### Requirement: The query is answered off the main thread

Where the platform provides workers, the search query SHALL be computed off the
main thread, so typing in the search field does not wait on a query already
running, whatever the vault's size. The results SHALL be identical to what the
same pure ranking computes in-process: the same corpus, the same query, the
same case mode, the same tiers and the same order. The corpus SHALL be handed
to the runner when its identity changes - a save or a scan - and never per
keystroke. A browser without workers SHALL answer the same queries in-process
with the same results.

#### Scenario: Results are the in-process results

- **GIVEN** a corpus and a query, answered off the main thread and in-process
- **WHEN** the two answers are compared
- **THEN** they hold the same paths in the same order, with the same tiers,
  snippets, and blocks

#### Scenario: Typing does not wait on a running query

- **GIVEN** a query running and more characters typed into the field
- **WHEN** the newer query is issued
- **THEN** the field has accepted the input, and the dropdown shows the newest
  run's results, never the superseded run's

#### Scenario: A save racing a query is answered against the new corpus

- **GIVEN** a query running when a save changes the corpus
- **WHEN** the query's answer would describe the old corpus
- **THEN** it is answered again against the new corpus, and the dropdown shows
  no result the new corpus does not hold

#### Scenario: A browser without workers answers in-process

- **GIVEN** a browser with no worker support
- **WHEN** the user types a query
- **THEN** the results are the same as the worker's would be, computed on the
  main thread
