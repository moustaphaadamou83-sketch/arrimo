/* Arrimo — built-in help in English: role, screens, first steps. Same keys as aide.fr.js. */
window.ARRIMO_I18N = window.ARRIMO_I18N || {};
window.ARRIMO_I18N.en = window.ARRIMO_I18N.en || {};
window.ARRIMO_I18N.en.aide = {
  titre: 'Help', bouton: 'Help', fermer: 'Close', votre_role: 'Your role', cet_ecran: 'This screen: {ecran}', a_quoi: 'What it is for',
  gestes: 'Main actions', erreurs: 'Common messages and what to do', autres: 'Other screens', revoir: 'See the first steps again',
  contact: 'A question? Contact your facility’s bed coordination team or the network manager.',
  roles: {
    coordonnateur: {
      titre: 'Bed coordination and emergency',
      texte: 'You follow your facility’s capacity, assign beds to waiting patients and organize transfers. '
        + 'In the ER, you add patients to the admission queue (Admissions tab) and follow the assignment of their bed.',
    },
    entretien: {
      titre: 'Housekeeping',
      texte: 'You only see the Cleaning screen: the list of beds to clean in the recommended order. Start at the top of the list (beds and ER stretchers), '
        + 'press “Start” when you enter the room, then “Done”.',
    },
    admin_etab: {
      titre: 'Facility administration',
      texte: 'In addition to the coordination screens, you manage accounts, units, rooms, beds and connectors for your facilities. '
        + 'Two-factor authentication is required to enter Administration.',
    },
    gestionnaire: {
      titre: 'Network manager',
      texte: 'You see the whole network. You manage the country configuration (thresholds, radius, protocols), facility activation, '
        + 'accounts and network connectors. Two-factor authentication is required to enter Administration.',
    },
  },
  ecrans: {
    'entretien-accueil': {
      nom: 'Housekeeping agent home',
      but: 'See at a glance what needs cleaning, what is in progress and what awaits a check, with the exact release time of each bed or stretcher.',
      gestes: [
        'Each card shows the location, release time, protocol and a Chrono counter for the current phase.',
        '“Start cleaning” stops the wait and starts timing the cleaning; “Cleaned, ready” makes the resource available again when the protocol allows.',
        'A released bed is never available before cleaning and, when required, the check.',
        'OG reports long waits and pending checks; “My tasks” summarizes your tasks.',
      ],
      erreurs: [['Release time unknown', 'No duration is estimated until the release time is recorded.']],
    },
    'mes-taches': {
      nom: 'My tasks',
      but: 'Find all your tasks in one place: room preparation, cleaning, administrative work, handovers and follow-ups.',
      gestes: [
        'Pick a category: to do, in progress, overdue, priority or done today.',
        'Each card says what to do, where, when and the priority; “Start” then “Finish”.',
        'Manager: assign a task to a person or put it back in the role queue.',
        'Manager: module settings (default due time, priority, cleaning time, intervention types) are at the bottom of the screen.',
      ],
      erreurs: [['Clean room confirmed by housekeeping', 'When a housekeeping account is active, only the housekeeping team confirms a room is clean.']],
    },
    flux: {
      nom: 'Arrimo Flow',
      but: 'See at a glance who arrives and who leaves: transports, transfers, departures to housing and ambulances, with scheduled time, actual time and estimated arrival when known.',
      gestes: [
        'Filter by arrivals, departures, today or tomorrow.',
        'An arrival pre-alert to acknowledge appears at the top: click “Acknowledge”.',
        'The Preparation column shows whether the room is ready, being prepared or to check.',
        'Open a movement’s record to see its full timeline, with the author of each step.',
      ],
      erreurs: [['ETA unavailable', 'No pre-alert or position allows an estimate: nothing is invented.']],
    },
    dsn: {
      nom: 'Health record (demo)',
      but: 'Demonstration clinical record (entirely fictitious patients): allergies, history, encounters, stays on real beds, simulated prescriptions and transition packages.',
      gestes: [
        'Open a patient, then the tab you need (Hospital stays, Prescriptions…).',
        'An admission is made on a real free bed: it is reserved then occupied in Beds.',
        'Prepare a transition: choose what to share, validate it, then send it.',
      ],
      erreurs: [['Bed not available', 'Choose a free bed; a stay’s bed is changed in Beds.']],
    },
    patients: {
      nom: 'Patients',
      but: 'Find a fictitious patient (demo and acceptance testing), verify their identity and review their visits: arrivals, bed requests, transfers and movements. Administrative history only, no clinical data.',
      gestes: [
        'Search by last name, first name or reference (P-…).',
        'Click “History”, compare the identity with the person, then confirm: access is logged.',
        'Open a new visit (consultation or admission); for an emergency arrival, enter the existing reference in “Emergency arrival” to avoid a duplicate.',
        'Close the visit with its outcome (discharged, admitted, transferred, cancelled).',
      ],
      erreurs: [
        ['“Verify the patient’s identity…”', 'The history opens only after the identity is confirmed.'],
        ['“A more recent visit is already open”', 'The arrival date entered is before the current visit: correct it or leave it empty.'],
      ],
    },
    support:{"nom": "Client support", "but": "Create and track requests for your facility.", "gestes": ["Describe the issue without medical information.", "Select a project and submit the request.", "Open the ticket to view public replies."], "erreurs": []},
    copilote: {
      nom: 'Copilot',
      but: 'The situation summary for the bed management meeting: alert level, ranked recommendations and answers to your questions. The Copilot proposes; you decide.',
      gestes: [
        'Read the overview and the 4 h, 12 h and 24 h forecast (with its margin); ask “Will we be full tonight?”.',
        'Read the level banner: pressure counts the patients waiting for a bed.',
        'Handle “Urgent” recommendations first; each one explains why.',
        'Click a recommendation’s button to apply it: nothing happens without your click.',
        'Ask a question or pick an example (“What should we do first?”).',
      ],
      erreurs: [
        ['“Bed … was just changed by someone else”', 'A colleague acted before you. The page refreshes: pick the next recommendation.'],
        ['“The Copilot is available once the module is enabled”', 'Your facility is not enabled yet. Contact the network manager.'],
      ],
    },
    reseau: {
      nom: 'Network',
      but: 'Capacity of nearby facilities and the search for a bed elsewhere, from closest to farthest, avoiding overflowing hospitals.',
      gestes: [
        'Choose the unit type, enter the patient reference and tick the needs (isolation, ventilation…).',
        'Click “Search”: the recommended facility comes first, with the reason.',
        'Click “Propose”, check the summary, then “Confirm and reserve”.',
        'Watch “Detected blockages”: beds that are not turning over when they should.',
      ],
      erreurs: [
        ['“Invalid patient reference”', 'Use the format shown (e.g. P-00000). Never enter a name or diagnosis.'],
        ['“No available bed left at …”', 'The last bed was just taken. Search again.'],
      ],
    },
    national: {
      nom: 'National',
      but: 'Every facility that shares its capacity, from nearest to farthest, with no distance limit: available and expected beds by unit type, stretchers, alert level.',
      gestes: [
        'Choose the unit type and the patient’s needs, then check “With a available bed only”.',
        'Limit the drive time if needed (30 min, 1 h, 2 h, 4 h).',
        'Open the map to see each facility’s alert level.',
        'Click “Transfer here”, enter the patient reference and confirm: the bed is held and the receiving facility is notified.',
      ],
      erreurs: [
        ['“No available bed left at …”', 'The last bed was just taken. Choose the next facility in the list.'],
        ['“This facility does not share its capacity”', 'It does not appear on the national dashboard; call it directly.'],
      ],
    },
    lits: {
      nom: 'Beds',
      but: 'All the facility’s beds by state: available, reserved, occupied, cleaning, unavailable. Every change is logged.',
      gestes: [
        'Filter by unit with the chips at the top.',
        'Reserve a available bed with the patient reference, then “Admit” on arrival.',
        'When the patient leaves, “Release”: the bed goes to cleaning.',
        'Record a planned discharge or designate an ALC patient from an occupied bed.',
        'Take a bed out of service with its reason (staff shortage, equipment…).',
      ],
      erreurs: [
        ['“Transition not allowed”', 'The cycle is fixed: available → reserved → occupied → cleaning → available. Follow the order.'],
        ['“This bed is linked to transfer … in progress”', 'Decline the transfer in the Transfers tab to free the bed.'],
      ],
    },
    urgence: {
      nom: 'ER',
      but: 'The ER stretchers: who is on a stretcher, for how long, in the hallway or not, and who is still waiting for a bed. The occupancy rate can exceed 100%.',
      gestes: [
        'Available: “Place a patient” with their reference (e.g. P-00000).',
        'Occupied: “Request a bed” adds the patient to the admission queue, linked to their stretcher.',
        'When a regular stretcher frees up, “Change stretcher” moves a patient out of the hallway.',
        'When the patient is admitted to a bed, the stretcher goes to cleaning on its own; “Cleaning done” makes it available.',
        'Watch times in orange (over 24 h) and red (over 48 h).',
      ],
      erreurs: [
        ['“… has a bed request in progress”', 'The patient is waiting for a bed: admit them from Admissions, or cancel their request before they leave.'],
        ['“Patient … is already on stretcher …”', 'A patient is on one stretcher at a time. Use “Change stretcher”.'],
      ],
    },
    admissions: {
      nom: 'Admissions',
      but: 'The queue of patients waiting for a bed, often on a stretcher in the ER, with the best available bed matching their needs.',
      gestes: [
        'Add a request: unit type, patient reference, priority, origin and needs.',
        'Click “Assign” to reserve the proposed bed.',
        'With no suitable bed here, network alternatives appear automatically under the request (“Insufficient capacity”); “See all destinations” opens the full list. Nothing is reserved without approval.',
        'When the patient arrives in the unit, click “Admit”.',
      ],
      erreurs: [
        ['“This request is no longer waiting”', 'A colleague already handled it. The queue refreshes.'],
        ['“This bed does not match … the patient’s needs”', 'Choose a bed with the required equipment, or look elsewhere.'],
      ],
    },
    transferts: {
      nom: 'Transfers',
      but: 'Incoming and outgoing transfers, step by step. Each step belongs to the facility concerned.',
      gestes: [
        'Receiving facility: “Room ready” once the room is prepared; the requester is notified. No record to create: the reference, needs and arrival time are enough.',
        'Receiving facility: “Accept” or “Decline” a request (the bed is already held for the patient).',
        'Requesting facility: “Arrange transport”, then “Confirm departure”.',
        'Receiving facility: “Confirm arrival”; the bed becomes occupied.',
      ],
      erreurs: [
        ['“This action belongs to …”', 'The other facility must act. The card shows who is expected.'],
        ['“Transfer … is no longer at the expected status”', 'Someone already did this step. The page refreshes.'],
      ],
    },
    secours: {
      nom: '911 emergency',
      but: 'Ambulances announced by pre-alert, before they arrive: company, unit, plate, crew, declared priority, category, expected time and position. No identity is sent. OG proposes the department from your rules; your team decides.',
      gestes: [
        '“Acknowledge the pre-alert”: confirms that a person has read it (the ambulance sees it).',
        'Department proposed by OG: “Confirm the department”, “Indicate another department” or “Decline the proposal”. Nothing is assigned automatically.',
        '“Preparation in progress”, then “Preparation complete”: the ambulance follows your preparation.',
        'On arrival: “Confirm the arrived vehicle” with the unit number. Another vehicle is recorded without closing the pre-alert. Then “Confirm handover”.',
        'Your emergency status: declare “Open”, “Limited capacity”, “Saturation” or “Diversion”; past the threshold, the declaration is flagged as stale.',
      ],
      erreurs: [
        ['“This step is not possible at this stage of the pre-alert”', 'Another step must be confirmed first, or the pre-alert changed destination. Open the history.'],
        ['“The version has changed”', 'Someone already acted on this pre-alert: the screen updates, try again if needed.'],
      ],
    },
    liaison: {
      nom: 'CHSLD liaison',
      but: 'Requests and movements of CHSLD residents to your hospital, kept apart from inter-hospital transfers: arrivals, reception, hospital stays, returns and history. Only the resident reference (R-00000) is visible.',
      gestes: [
        'CHSLD arrivals: “Confirm receipt” of the request, then “Accept” or “Decline” according to your rules.',
        'To receive: after the CHSLD confirms departure, “Confirm arrival” once the resident is physically here.',
        '“Direct / admit the patient”: decided by authorized staff. Choose a free compatible bed, a free stretcher or the admission queue. No clinical priority is assigned.',
        'Hospital stays: “Prepare the return to the CHSLD”. Returns in progress: the CHSLD accepts and checks the room, you confirm departure, it confirms arrival and then reinstates the resident.',
      ],
      erreurs: [
        ['“This step is not possible at this stage of the coordination”', 'Another step must be confirmed first (for example departure by the CHSLD). The card shows the last confirmation.'],
        ['“A return to the CHSLD is already being prepared”', 'The return already exists: follow it in “Hospital stays and returns”.'],
      ],
    },
    continuite: {
      nom: 'Trail',
      but: 'Follow each resident’s full pathway between the long-term care centre, the ambulance and the hospital: six steps, one person responsible per step, the same times on both sides.',
      gestes: [
        'Open an ongoing pathway to see the current step, who must act and since when.',
        'A step waiting too long is flagged: follow up with the named person responsible.',
        'Tick “Also show older ones” to find completed pathways.',
      ],
      erreurs: [
        ['No ongoing pathway', 'No resident is currently between two facilities.'],
      ],
    },
    chrono: {
      nom: 'Chrono',
      but: 'See ambulances on the way and at the door, with the time elapsed since arrival, and record triage start, triage end and stretcher released. The ambulance and the CCS read the same times.',
      gestes: [
        'The clock turns orange at 15 min and red at 20 min: the minutes and the word are always written.',
        'Click “Triage start”, “Triage end”, then “Stretcher released” when it happens.',
        'A forgotten step or a wrong time is fixed with “Correct the time” and a reason; nothing is erased.',
        'The monthly report gives means, medians and shares beyond target; export it as CSV.',
      ],
      erreurs: [
        ['Step H12 is missing', 'First add the missing time with “Correct the time”.'],
      ],
    },
    'transports-planifies': {
      nom: 'Non-urgent transport',
      but: 'Book a non-urgent transport and follow its confirmation, pick-up and arrival.',
      gestes: [
        'Click “Book a transport”, choose the bed to free (or enter the reference), the reason, the destination, the time slot and the vehicle.',
        'When the carrier confirms, the bed becomes “awaiting transport” at the confirmed time; at pick-up, it goes to cleaning.',
        'Book the day before if possible; you can cancel until the patient is picked up.',
      ],
      erreurs: [['Invalid time slot', 'The end must follow the start, within 12 h.']],
    },
    bourse: {
      nom: 'Placement exchange',
      but: 'See free and upcoming places of residential resources, ranked by needs covered and proximity, with the reason for the ranking.',
      gestes: ['Filter by resource type, needs and distance.', 'Print the one-page sheet (no diagnosis) of an ALC patient.', 'Invite a professional without an account with a named 7-day link, revocable.'],
      erreurs: [['Work email required', 'Personal addresses are not accepted for a guest link.']],
    },
    donnees: {
      nom: 'Data',
      but: 'Follow the region’s and the facility’s indicators: door times, transfers, ALC, free places, waiting lists by resource type, declines by reason.',
      gestes: ['Choose the period.', 'Cells of 1 to 4 are masked (“< 5”) to protect people.', 'Export the table as CSV: no patient reference.'],
      erreurs: [['Module disabled', 'The Data module must be enabled by the administration.']],
    },
    crise: {
      nom: 'Crisis mode',
      but: 'Evacuate the facility safely: one place proposed per resident, confirmed by the team; departure, arrival and return tracked; families notified.',
      gestes: ['Start the evacuation with its reason.', 'Confirm the proposed place for each resident: the place is reserved.', 'Record the departure (transport mode), the arrival, then plan the return; lift the evacuation at the end.'],
      erreurs: [['No free bed left', 'Choose another destination from the list of regional places.']],
    },
    visites: {
      nom: 'Confirmed visits',
      but: 'Plan visits from the CLSC or the provider and see whether they took place; record care given by the residence when a visit is missed.',
      gestes: ['Plan a visit (or a series): resident, type, provider, time slot.', 'A visit with no arrival during its time slot becomes “missed” and you are notified.', 'Choose the care given instead, then check the monthly report.'],
      erreurs: [['Invalid time slot', 'The end must follow the start, within 8 h.']],
    },
    eviter: {
      nom: '911 emergency · prepare the call-out',
      but: 'Before calling the ambulance, review your facility’s checklist and alternatives; record the team’s decision.',
      gestes: ['Review the checklist from your protocol.', 'If an alternative is enough, click “Transfer avoided thanks to it”; otherwise “Transfer made”.', 'The administration writes the checklist and contact details.'],
      erreurs: [['Outdated version', 'Someone changed the checklist: reload the screen.']],
    },
    'flux-domicile': { nom: 'Transfers · Home', but: 'Movements to or from home, in the same Flow (same record, same timeline).', gestes: ['Open a movement to see its shared record.'], erreurs: [] },
    'flux-autres': { nom: 'Transfers · Other movements', but: 'Movements that fit no other category, to be checked.', gestes: ['Open a movement to specify its nature.'], erreurs: [] },
    'flux-historique': { nom: 'Transfers · History', but: 'Closed movements (arrived, completed, declined, cancelled), available without cluttering operational screens.', gestes: ['Search a reference or browse the last days.'], erreurs: [] },
    'urgence-statuts': { nom: 'Emergency · Status and closures', but: 'Declare the emergency department status and plan service closures, seen by the CCS and ambulances.', gestes: ['Declare the actual status; plan a closure with its expected reopening.'], erreurs: [] },
    conges: {
      nom: 'Discharges',
      but: 'Prepare departures: today, tomorrow and upcoming discharges, destination, transport, obstacles and expected availability. A planned discharge is never a free bed.',
      gestes: ['Click a tile (today, delayed, transport needed…) to filter the list.', 'Clear the obstacles shown (transport to confirm, destination to specify), then record the departure in Beds.', 'The Chrono counter shows the delay or preparation time, the same duration as in Chrono.'],
      erreurs: [['Availability cannot be calculated', 'A confirmed discharge time is needed; the bed becomes available only after departure and cleaning.']],
    },
    'c-departs': {
      nom: 'Departures',
      but: 'Follow exits and end of stay. Temporary hospital stays and absences keep their place: they are not departures.',
      gestes: ['Open a resident’s record to register an end of stay.', 'Follow a hospital stay in Transfers → Hospital and residence.'],
      erreurs: [['Place kept', 'A kept place is never counted as available.']],
    },
    'c-alertes': {
      nom: 'Alerts',
      but: 'All the facility’s alerts: active, watch, escalations, being handled, resolved and history. The same source as Chrono and the bell.',
      gestes: ['Pick a tab, then acknowledge, start an action or confirm the resolution.', 'Open an alert’s history to see who did what and when.'],
      erreurs: [['Outdated version', 'Someone already handled the alert: the screen reloads.']],
    },
    vigilance: {
      nom: 'Alerts',
      but: 'Active alerts, watch, escalations, being handled, resolved and history, explained: origin, threshold, fact or hypothesis, suggested action and owner. Discharges have their own module.',
      gestes: [
        'Pick a tab (Active, Watch, Escalations, Being handled, Resolved, History).',
        'Acknowledge, start an action from the list or confirm the resolution; the history keeps every step.',
        'For each alert, read the origin and threshold, then decide on the suggested action: nothing is cancelled automatically.',
      ],
      erreurs: [
        ['Periodic check is late', 'Figures are still read live; tell technical support if the delay persists.'],
      ],
    },
    nettoyage: {
      nom: 'Cleaning',
      but: 'Beds to clean, in the recommended order: units where patients are waiting for a bed come first.',
      gestes: [
        'Take the bed at the top of the list.',
        'Press “Start” when you enter the room.',
        'Press “Done” when the room is ready: the bed becomes available everywhere.',
      ],
      erreurs: [
        ['“This bed is not waiting for cleaning”', 'Cleaning was already started or confirmed by a colleague.'],
        ['“Your role gives access to the Cleaning screen only”', 'This is normal: the other screens are for coordination.'],
      ],
    },
    nsa: {
      nom: 'ALC',
      but: 'Patients who no longer need acute care and are waiting for another resource (long-term care, intermediate resource…), compared with the target.',
      gestes: [
        'Follow the ALC rate against the target.',
        'Update each patient’s expected destination.',
        'Remove the ALC status when the patient needs acute care again.',
      ],
      erreurs: [
        ['“Bed … is not occupied”', 'ALC status only applies to an occupied bed.'],
      ],
    },
    indicateurs: {
      nom: 'Indicators',
      but: 'Figures to track progress and support reporting: occupancy, wait before bed, transfer times, declines, cleaning.',
      gestes: [
        'Choose the period (7, 30 or 90 days).',
        'Compare cleaning time with the target.',
        'Export as CSV for your reports.',
      ],
      erreurs: [
        ['“Export failed”', 'Your session may have expired. Sign in again and retry.'],
      ],
    },
    journal: {
      nom: 'Log',
      but: 'Who changed what, and when, including refused attempts. The log cannot be changed or deleted.',
      gestes: [
        'Find an action by its bed or transfer number.',
        'Refused actions appear in red, with their reason.',
      ],
      erreurs: [],
    },
    params: {
      nom: 'Settings',
      but: 'The configuration in force (radius, forecast horizon, targets) and facility activation.',
      gestes: [
        'Check the values used by Arrimo.',
        'Network manager: enable a facility or change its sharing level.',
      ],
      erreurs: [
        ['“Reserved for the network manager”', 'Only the network manager changes activation and sharing.'],
      ],
    },
    admin: {
      nom: 'Administration',
      but: 'Accounts, units, rooms and beds, country configuration, connectors and the administration log.',
      gestes: [
        'First enable two-factor authentication in My account.',
        'Create an account, or reset the password of someone who forgot it: the temporary password is shown only once.',
        'Add units, rooms and beds, and tick their equipment.',
        'Create a connector for the hospital system; the key is shown only once.',
        'CSV import: download a template, fill it, “Check” shows each error by line, then “Import” (all or nothing).',
      ],
      erreurs: [
        ['“Enable two-factor authentication”', 'Go to My account, scan the QR code, enter the 6-digit code.'],
        ['“An account already exists with this address”', 'Find the person in the list; re-enable or reset their account.'],
      ],
    },
    compte: {
      nom: 'My account',
      but: 'Your password, two-factor authentication and the interface language.',
      gestes: [
        'Change your password: at least 12 characters, with letters and numbers.',
        'Enable two-factor authentication with an app (Microsoft Authenticator, Google Authenticator…).',
        'Choose the interface language.',
      ],
      erreurs: [
        ['“Incorrect code. Check the time on your phone”', 'Your phone’s time must be set automatically. Try again with the next code.'],
        ['“Current password is incorrect”', 'Check what you typed. If you forgot it, ask your administrator for a reset.'],
      ],
    },
  },
  premiers_pas: {
    titre: 'First steps in Arrimo',
    intro: 'Arrimo helps find the right bed, in the right place, faster. Here is what you need to get started.',
    commun: [
      'No medical data: only a patient reference (e.g. P-00000). Never a name or diagnosis.',
      'Every action is logged. A bed can only be taken once.',
      'The “Help” button at the top explains the screen you are on.',
    ],
    roles: {
      equipe_soins: ['Start with “Continuity of care” → “My day”: your tasks, the interventions to do or confirm and the residents away from the home.', 'A reserved intervention (reserved act) can only be performed by an authorised professional; you can always request it.', 'Report any incident in “Incidents”; in a life-threatening emergency, call 911 first.'],
      coordonnateur: ['Start with the Copilot tab: alert level and recommendations.', 'In the ER, the ER tab shows the stretchers; “Request a bed” adds the patient to the admission queue.'],
      entretien: ['Your screen is Cleaning: take the bed at the top of the list.', 'Press “Start”, then “Done”.'],
      admin_etab: ['Enable two-factor authentication in My account before entering Administration.', 'Create your team’s accounts and check your units and beds.'],
      gestionnaire: ['Enable two-factor authentication in My account before entering Administration.', 'The Copilot shows each hospital’s level and possible offloading.'],
    },
    ok: 'Got it',
  },
};
