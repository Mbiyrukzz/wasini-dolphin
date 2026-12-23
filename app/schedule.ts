import type { Scheduler } from '@tylix/core'
import { sendReminders } from './services/Reminders.js'

// Runs with "tylix schedule:work", next to the web server.
export async function schedule(scheduler: Scheduler) {
  scheduler.every('15m', async () => {
    const sent = await sendReminders()
    if (sent) console.log(`Sent ${sent} trip reminder(s).`)
  })
}
