import type { Scheduler } from '@tylix/core'
import { backup } from './services/Backup.js'
import { sendReminders, sendThanks } from './services/Reminders.js'

// Runs with "tylix schedule:work", next to the web server.
export async function schedule(scheduler: Scheduler) {
  scheduler.every('15m', async () => {
    const [reminders, thanks] = [await sendReminders(), await sendThanks()]
    if (reminders || thanks) console.log(`Sent ${reminders} trip reminder(s) and ${thanks} thank-you email(s).`)
  })
  scheduler.daily('02:00', async () => {
    const file = await backup()
    if (file) console.log(`Backup written to ${file}`)
  })
}
