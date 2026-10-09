import { useAuth } from '../../contexts/AuthContext.js';
import { NewPasswordFlow } from './NewPasswordFlow.js';

/** The page the emailed reset link opens. */
export const ResetPasswordPage = () => {
  const { resetPassword } = useAuth();
  return (
    <NewPasswordFlow
      title="בחירת סיסמה חדשה"
      submitLabel="שמירת הסיסמה"
      redeem={resetPassword}
      deadCode="INVALID_RESET_TOKEN"
      deadMessage="הקישור אינו תקין, שפג תוקפו, או שכבר נעשה בו שימוש. אפשר לבקש קישור חדש."
      deadAction={{ to: '/forgot-password', label: 'בקשת קישור חדש' }}
      doneMessage="הסיסמה שונתה. כל ההתחברויות הקודמות לחשבון נותקו"
    />
  );
};
