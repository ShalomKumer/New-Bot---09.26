import { ApiError } from '../../api/authClient.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { NewPasswordFlow } from './NewPasswordFlow.js';

/** What the person is told when the old address was taken by another account meanwhile. */
const ADDRESS_TAKEN =
  'הכתובת הקודמת כבר שייכת לחשבון אחר, ולכן אי אפשר להחזיר אותה. פנו אלינו ונטפל בזה';

/**
 * The page the "this was not me" link in the old address's mail opens: the address comes back, the
 * person chooses a new password, and every session of the account ends. Open to everyone, like the
 * reset page - whoever holds the link cannot be assumed to be signed in.
 */
export const UndoEmailChangePage = () => {
  const { undoEmailChange } = useAuth();
  return (
    <NewPasswordFlow
      title="החזרת הכתובת הקודמת"
      intro="אם מישהו החליף את כתובת האימייל של החשבון בלי ידיעתכם, כאן מחזירים את הכתובת הקודמת ובוחרים סיסמה חדשה."
      consequence="כל ההתחברויות לחשבון ינותקו."
      submitLabel="החזרת הכתובת ושמירת הסיסמה"
      redeem={undoEmailChange}
      deadCode="INVALID_EMAIL_CHANGE_UNDO_TOKEN"
      deadMessage="הקישור אינו תקין, שפג תוקפו, או שכבר נעשה בו שימוש. אם עדיין אין לכם גישה לחשבון, פנו אלינו."
      deadAction={{ to: '/login', label: 'להתחברות' }}
      doneMessage="הכתובת הקודמת הוחזרה והסיסמה שונתה. כל ההתחברויות לחשבון נותקו"
      failureMessage={(error) =>
        error instanceof ApiError && error.code === 'EMAIL_TAKEN' ? ADDRESS_TAKEN : undefined
      }
    />
  );
};
