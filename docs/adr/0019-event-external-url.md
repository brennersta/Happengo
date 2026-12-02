# ADR 0019 · Event information link

**Status** Accepted

**Date** 2026-12-02

An event can have one optional public HTTPS link for information or tickets. Event and profile links share URL validation. The app shows the destination host and opens it directly. The server stores the normalized URL without fetching the destination. Future event imports can use this field for the source page.
