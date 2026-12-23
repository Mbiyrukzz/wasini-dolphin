import type { Router } from '@tylix/core'
import { BookingController } from '../controllers/BookingController.js'
import { MpesaController } from '../controllers/MpesaController.js'
import { StaffController } from '../controllers/StaffController.js'

// Public routes: no login needed.
export async function publicRoutes(router: Router) {
  const bookings = new BookingController()
  const mpesa = new MpesaController()

  router.get('/api/public/catalogue', (req, res) => bookings.catalogue(req, res))
  router.get('/api/public/packages/:slug', (req, res) => bookings.package(req, res))
  router.get('/api/public/availability', (req, res) => bookings.availability(req, res))
  router.post('/api/public/bookings', (req, res) => bookings.storeGuest(req, res))

  // The private link in the emails: the token is the key.
  router.get('/api/public/trips/:token', (req, res) => bookings.showLinked(req, res))
  router.post('/api/public/trips/:token/cancel', (req, res) => bookings.cancelLinked(req, res))
  router.post('/api/public/trips/:token/pay', (req, res) => bookings.payLinked(req, res))

  // Called by M-Pesa; the key is in the address we give them.
  router.post('/api/public/mpesa/:id/:key', (req, res) => mpesa.callback(req, res))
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
  router.get('/api/staff/settings', (req, res) => staff.settings(req, res))
  router.put('/api/staff/settings/site', (req, res) => staff.updateSite(req, res))
  router.put('/api/staff/settings/trips/:slug', (req, res) => staff.updateTrip(req, res))
}
