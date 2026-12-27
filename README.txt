Trade Buddy — React v6.0
========================

Trade Buddy is a student marketplace with a React frontend, Node.js HTTP API and SQLite database.

Run
---
1. Install Node.js 22.5+.
2. Open this folder in a terminal.
3. Run: npm start
4. Open: http://localhost:3000

You can also double-click START_TRADE_BUDDY.bat on Windows.

Frontend
--------
- React is used for the complete browser UI and client-side routing.
- React code: react/react-app.js
- React runtime: react/react.production.min.js and react/react-dom.production.min.js
- React styles and theme system: react/style.css
- All HTML entry pages mount the same React application; there is no legacy page-by-page app.js flow.

Backend
-------
- Node.js built-in HTTP server
- SQLite database
- Existing authentication, listings, messaging, deals, quantities, notifications, favorites, reports, recommendations, analytics and admin APIs are retained.
- React never accesses SQLite directly; React -> HTTP/JSON API -> Node.js -> SQLite.

React UI modules
----------------
Home, Login, Registration, Browse/Search/Filter, Create/Edit Listing, Contact Seller, Conversations, Notifications, Favorites, Profile, Spending Analysis, Discover/Recommendations, Settings and Admin.

Marketplace behavior
--------------------
- Multi-quantity inventory and atomic reservations; no bidding/overbooking.
- Seller can accept, reject, release, sell or trade reserved deals.
- Buyer and seller can keep messaging after a reservation.
- Sellers can edit/remove their own listings.
- Product images are resized/compressed in the browser before upload.
- Product ratings are only for qualifying products (listed quantity greater than 5); user/seller ratings are not used.
- Browse and Discover preserve the cheaper-alternative recommendation behavior.
- Profile contains weekly/monthly/yearly spending analytics, breakdown and animated cash-flow view.

Theme
-----
Light mode uses cream/white + forest green with restrained dark-cyan highlights.
Dark mode uses jet black + soft white with restrained darker flame-orange highlights.
Theme changes are smooth and persisted in local storage.

Database
--------
trade_buddy.db is created automatically on first run. The existing schema and migrations from the approved marketplace version are retained.

Rollback
--------
The previous stable v5 project is kept separately in the conversation as the rollback baseline.
