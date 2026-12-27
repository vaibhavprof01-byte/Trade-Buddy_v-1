# Trade Buddy React v6

## Architecture
React UI -> HTTP/JSON API -> Node.js -> SQLite

The complete user-facing website is rendered by React. The backend remains the existing Node.js + SQLite implementation so marketplace rules and data integrity stay centralized.

## Main React pieces
- `react/react-app.js` — single React application, reusable components, route handling, authentication state, listing forms, conversations, deals, recommendations, analytics, settings and admin UI.
- `react/react.production.min.js` — local React runtime.
- `react/react-dom.production.min.js` — local ReactDOM runtime.
- `react/style.css` — responsive layout, separated light/dark themes, marketplace cards, forms, analytics and motion.

## Routes
`/`, `/login`, `/register`, `/browse`, `/trade`, `/contact`, `/messages`, `/notifications`, `/favorites`, `/profile`, `/recommendations`, `/settings`, `/admin`

The `.html` entry files are also mapped to the React route for compatibility with direct links/bookmarks.

## Run
```bash
npm start
```
Open `http://localhost:3000`.

No external React package download is required for the browser runtime because React and ReactDOM are vendored locally.
