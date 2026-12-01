# Spec Delta

## ADDED Requirements

### Requirement: The open page's file can be read again on request

The app SHALL re-read one page's file when the user asks for it, independently
of the refresh that follows a window regaining focus. The read SHALL cover that
file alone: it SHALL NOT list the folder or read any other page, and it SHALL
NOT write to the folder. A failed read SHALL leave the page and every file as
they were.

#### Scenario: An edit made outside the app arrives without a refresh

- **GIVEN** a folder open in a tab that stays focused, and a page whose file
  another tool has just changed
- **WHEN** the user reloads that page
- **THEN** the page shows the file's new text

#### Scenario: The reload reads the open page alone

- **GIVEN** a folder holding many notes
- **WHEN** the user reloads one page
- **THEN** that page's file is the only one read, and the folder is not listed

#### Scenario: Nothing in the folder is written

- **WHEN** a page is reloaded
- **THEN** every file in the folder is unchanged

#### Scenario: A failed read changes nothing

- **GIVEN** a page whose file cannot be read, because it was removed or the
  folder's permission was revoked
- **WHEN** the user reloads that page
- **THEN** the page shows the text it showed before and its references and
  backlinks are unchanged
