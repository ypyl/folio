# Diagrams

A fenced code block whose info string is `mermaid` draws as a picture. The text
stays the page's own text: edit the fence and the drawing follows, and the
Markdown is what the file holds.

> Demo guide. #Welcome has the table of contents.

## A drawing that is just a fence

The block below draws what Folio does with a folder. Put the caret inside it and
the source comes back; move the caret away and the drawing returns.

```mermaid
flowchart LR
  Folder[Markdown folder] --> Index[In-memory index]
  Index --> Pages[Pages]
  Index --> Search[Search]
  Index --> Panels[Links and Contents]
```

## The source is the page's own text

Nothing is added to the vault for a diagram: no image file, no sidecar, no
setting. The fence is page text, so `Ctrl/Cmd+P` finds it like any other text,
and a hit lands the caret in the fence with the source showing.

## On a slide, too

A diagram draws on a slide as well. Open #Presenting to see how a page becomes a
deck, then present this one from its row menu.
