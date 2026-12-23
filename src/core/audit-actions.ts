/**
 * Every kind of admin action the console writes to the audit log, in the words the Audit log page shows.
 * A test reads the server code and fails when it writes an action that is missing here, so a new kind of change
 * cannot be recorded without also being filterable.
 */
export const ACTION_LABEL: Record<string, string> = {
  CREATE_CLUB: 'Club onboarded',
  UPDATE_CLUB: 'Club edited',
  SUSPEND_CLUB: 'Club suspended',
  UNSUSPEND_CLUB: 'Club reactivated',
  RESET_PASSWORD: 'Owner password reset',
  DELETE_CLUB: 'Club deleted',
  UPDATE_TICKET: 'Support request',
  SUPPORT_REPLY: 'Support reply',
  VIEW_AS_OWNER: 'Viewed club as owner',
  UPDATE_PLANS: 'Plans and prices',
  UPDATE_DISCOUNT: 'Discount codes',
  RECORD_PAYMENT: 'Payment recorded',
  UPDATE_PAYMENT_DETAILS: 'Payment details',
  SET_MIN_VERSION: 'Force update',
  SEND_ANNOUNCEMENT: 'Announcements',
  UPDATE_SWITCH: 'Settings switches',
  UPDATE_TERRITORY: 'Territories',
  SET_LOCATION: 'Club position on the map',
  UPDATE_LEAD: 'Leads',
};

export const AUDIT_ACTIONS = Object.keys(ACTION_LABEL);

/** The label for an action, or a readable version of its name for one this list does not know. */
export const actionLabel = (action: string) => ACTION_LABEL[action] ?? action.toLowerCase().replace(/_/g, ' ');
