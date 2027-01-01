import type { Router } from '@tylix/core'
import { BookingController } from '../controllers/BookingController.js'
import { ContactController } from '../controllers/ContactController.js'
import { InboxController } from '../controllers/InboxController.js'
import { PaymentController } from '../controllers/PaymentController.js'
import { DeskController } from '../controllers/DeskController.js'
import { StaffController } from '../controllers/StaffController.js'
import { StoryController } from '../controllers/StoryController.js'

// Public routes: no login needed.
export async function publicRoutes(router: Router) {
  const bookings = new BookingController()
  const payments = new PaymentController()

  router.get('/api/public/catalogue', (req, res) => bookings.catalogue(req, res))
  router.get('/api/public/packages/:slug', (req, res) => bookings.package(req, res))
  router.get('/api/public/availability', (req, res) => bookings.availability(req, res))
  router.post('/api/public/bookings', (req, res) => bookings.storeGuest(req, res))

  const contact = new ContactController()
  router.post('/api/public/messages', (req, res) => contact.message(req, res))
  router.get('/api/public/reviews', (req, res) => contact.reviews(req, res))
  router.post('/api/public/reviews', (req, res) => contact.review(req, res))

  const stories = new StoryController()
  router.get('/api/public/stories', (req, res) => stories.index(req, res))
  router.get('/api/public/stories/:slug', (req, res) => stories.show(req, res))

  // The private link in the emails: the token is the key.
  router.get('/api/public/trips/:token', (req, res) => bookings.showLinked(req, res))
  router.post('/api/public/trips/:token/cancel', (req, res) => bookings.cancelLinked(req, res))
  router.post('/api/public/trips/:token/pay', (req, res) => bookings.payLinked(req, res))
  router.post('/api/public/trips/:token/card', (req, res) => bookings.cardLinked(req, res))

  // Called by M-Pesa; the key is in the address we give them.
  router.post('/api/public/mpesa/:id/:key', (req, res) => payments.mpesa(req, res))
  // Called by Paystack; we ask Paystack before believing it.
  router.post('/api/public/card', (req, res) => payments.card(req, res))
}

// Protected routes: every route here requires a logged-in user.
export async function protectedRoutes(router: Router) {
  const bookings = new BookingController()

  router.get('/api/bookings', (req, res) => bookings.index(req, res))
  router.post('/api/bookings', (req, res) => bookings.store(req, res))
  router.post('/api/bookings/:id/cancel', (req, res) => bookings.cancel(req, res))

  // Staff only: the controller checks STAFF_EMAILS on every call.
  const staff = new StaffController()
  router.get('/api/staff/bookings', (req, res) => staff.index(req, res))
  router.post('/api/staff/bookings/:id/confirm', (req, res) => staff.act(req, res, 'confirm'))
  router.post('/api/staff/bookings/:id/decline', (req, res) => staff.act(req, res, 'decline'))
  router.post('/api/staff/bookings/:id/cancel', (req, res) => staff.act(req, res, 'cancel'))
  const desk = new DeskController()
  router.post('/api/staff/bookings', (req, res) => desk.create(req, res))
  router.post('/api/staff/bookings/:id/move', (req, res) => desk.move(req, res))
  router.post('/api/staff/bookings/:id/payments', (req, res) => desk.addPayment(req, res))
  const inbox = new InboxController()
  router.get('/api/staff/inbox', (req, res) => inbox.index(req, res))
  router.post('/api/staff/messages/:id/answered', (req, res) => inbox.answered(req, res))
  router.delete('/api/staff/messages/:id', (req, res) => inbox.removeMessage(req, res))
  router.post('/api/staff/reviews/:id/publish', (req, res) => inbox.publish(req, res))
  router.delete('/api/staff/reviews/:id', (req, res) => inbox.removeReview(req, res))
  const stories = new StoryController()
  router.get('/api/staff/stories', (req, res) => stories.all(req, res))
  router.post('/api/staff/stories', (req, res) => stories.create(req, res))
  router.put('/api/staff/stories/:id', (req, res) => stories.update(req, res))
  router.delete('/api/staff/stories/:id', (req, res) => stories.remove(req, res))
  router.get('/api/staff/closed-days', (req, res) => desk.closed(req, res))
  router.post('/api/staff/closed-days', (req, res) => desk.close(req, res))
  router.delete('/api/staff/closed-days/:day', (req, res) => desk.reopen(req, res))
  router.post('/api/staff/settings/trips/:slug/photo', (req, res) => desk.photo(req, res))
  router.delete('/api/staff/settings/trips/:slug/photo', (req, res) => desk.removePhoto(req, res))
  router.get('/api/staff/settings', (req, res) => staff.settings(req, res))
  router.put('/api/staff/settings/site', (req, res) => staff.updateSite(req, res))
  router.put('/api/staff/settings/trips/:slug', (req, res) => staff.updateTrip(req, res))
}
