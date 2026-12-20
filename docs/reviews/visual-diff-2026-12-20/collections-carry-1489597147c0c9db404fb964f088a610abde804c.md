# Collections carried over a renderer change

`npm run templates:visual-diff -- --base 1489597147c0c9db404fb964f088a610abde804c --apply` rendered every eligible setup whose decision was current under 1489597147c0c9db404fb964f088a610abde804c with both renderers, each screen and result at 1200 and 375 px with the close control, a refused field and the countdown drawn. 313 were pixel-identical and carried; 0 are listed for review. Both renderers used the same currently bundled local font files. This verifies layout under the intended faces, not historical font delivery; the new local delivery restores those faces when remote fonts are disabled. 

A Collection's revision hashes its setups' revisions, so these went stale with no change to their items, order, words or screens. Each is carried with its previous evidence. Not a new review.

- sale-planning
- launch-a-collection
- reader-relationships
- help-shoppers-choose
- prepare-a-visit
- useful-store-details
- explain-the-service
- halloween-2026
- black-friday-cyber-monday-2026
- everyday-extraordinary
