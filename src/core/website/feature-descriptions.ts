// Public benefits and examples for the selectable areas in the Homeish registry.
import type { ModuleKey } from '../modules';

export const featureDescriptions: Record<
  Exclude<ModuleKey, 'core'>,
  { benefit: string; detail: string }
> = {
  visitor: {
    benefit: 'Know who is expected at the gate.',
    detail:
      'Residents can share a guest pass or answer a request from the guard. Gate records distinguish permission from a recorded arrival or departure.',
  },
  delivery: {
    benefit: 'Follow a parcel from arrival to collection.',
    detail:
      'Guards log deliveries and residents can respond. Societies that switch on parcel custody can also track where a parcel is held and who collected it.',
  },
  staff: {
    benefit: 'See which shifts still need cover.',
    detail:
      'Plan shifts, record attendance and arrange replacements for absences. Residents can review helper visits for their own flat.',
  },
  parking: {
    benefit: 'Keep track of spaces and visitor parking.',
    detail:
      'Manage space allocations and waiting lists. Residents can request visitor parking passes and report a vehicle in the wrong space.',
  },
  patrol: {
    benefit: 'See which checkpoints a guard visited.',
    detail:
      'Guards scan QR codes on their rounds, report incidents and leave notes for the next shift. Missed checkpoints are flagged for review.',
  },
  sos: {
    benefit: 'Alert the society team in an emergency.',
    detail:
      'Residents can raise a medical, fire or security alert. Responders can acknowledge it, add updates and close it. This does not call emergency services.',
  },
  billing: {
    benefit: 'See how dues were calculated and what is paid.',
    detail:
      'Administrators issue bills, check UPI references, record cheque clearance and correct payments. Residents can check the charges and balance for their flat.',
  },
  expense: {
    benefit: 'Check where society money went.',
    detail:
      'Record expenses, review approvals and match bank entries to the books before closing the month. A review does not certify the accounts.',
  },
  vendor: {
    benefit: 'Compare what was ordered, received and billed.',
    detail:
      'Keep vendor terms and contracts together. Follow a purchase request through approval, record what arrived and check the invoice against the order.',
  },
  metering: {
    benefit: 'Follow consumption from one reading to the next.',
    detail:
      'Record meter readings and review usage. Where billing is connected, administrators can use the readings to prepare utility charges.',
  },
  directory: {
    benefit: 'Find neighbours and identify registered vehicles.',
    detail:
      'Residents can check the society directory and request protection for sensitive details. Guards have a separate vehicle lookup, not the resident directory.',
  },
  tenancy: {
    benefit: 'Coordinate a move without losing pending work.',
    detail:
      'Track move requests, owner consent and handover checks. Residents can also apply for certificates and renovation permissions.',
  },
  document: {
    benefit: 'Find shared files without searching old messages.',
    detail:
      'Organise records in folders and choose who can read them. Residents see the documents shared with them, not every society file.',
  },
  service_request: {
    benefit: 'Follow repairs beyond the first complaint.',
    detail:
      'Report a problem in a flat or shared space, follow the assignment and check the repair. A failed check can send the work back for another visit.',
  },
  housekeeping: {
    benefit: 'Spot supplies that are running low.',
    detail:
      'Housekeeping supervisors record stock received and used. A low stock alert can prompt a follow-up duty when the society enables that link.',
  },
  amc: {
    benefit: 'Check that contracted visits actually happen.',
    detail:
      'Plan service visits under an annual maintenance contract, check completed work against what was promised and see which contracts need renewal.',
  },
  asset: {
    benefit: 'Keep a repair history for each asset.',
    detail:
      'Record when a lift or pump stops working, when service resumes and whether the same fault returns under warranty.',
  },
  home_services: {
    benefit: 'Find local help for work inside the flat.',
    detail:
      'Residents can browse service providers listed by the society and rate their work. The society administrator maintains the list.',
  },
  major_works: {
    benefit: 'Follow major repairs and redevelopment.',
    detail:
      'Committee members can compare proposals. Residents can follow the project updates shared with them without seeing private evaluations.',
  },
  notice: {
    benefit: 'Ask residents to acknowledge important notices.',
    detail:
      'Administrators can see who still needs to respond. Committee authors see totals for their own notices. Opening a notice does not count as acknowledgement.',
  },
  amenity: {
    benefit: 'Organise bookings, classes and venue hire.',
    detail:
      'Residents can book facilities and enrol in classes. Administrators can schedule recurring sessions and track deposits, inspections and damage.',
  },
  poll: {
    benefit: 'Collect votes and explain what happens next.',
    detail:
      'Eligible residents can vote in society polls. The committee can draft a response to an advisory poll for an administrator to publish.',
  },
  meeting: {
    benefit: 'Keep meeting decisions and minutes together.',
    detail:
      'Prepare agendas for committee and annual general meetings, record attendance and share minutes with the intended audience.',
  },
  event: {
    benefit: 'Plan events around actual responses.',
    detail:
      'Invite residents, collect attendance responses and track voluntary contributions for a campaign separately from regular maintenance dues.',
  },
  community: {
    benefit: 'Connect with neighbours inside the society.',
    detail:
      'Join moderated discussions, list items to sell or give away and post lost-and-found notices.',
  },
  language: {
    benefit: 'Use the app in English or Hindi.',
    detail:
      'Hindi is included in every plan. Once enabled for the society, members can choose their language. Messages written by people stay in the original language.',
  },
};
