import app from "./app"
import { env } from "./config/env"

// On Vercel the exported app is the function; locally we listen.
if (!process.env.VERCEL) {
  app.listen(env.PORT, () => {
    console.log(`API listening on http://localhost:${env.PORT}`)
  })
}

export default app
