import { Link } from 'react-router';
import { AdminPage } from '../../../dna/admin/AdminPage.js';
import { LoadingState } from '../../../dna/system/LoadingState.js';
import { textActionClassName } from '../../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../../dna/ui/feedback/Alert.js';
import { useAdminUserPage } from './useAdminUserPage.js';
import { Person } from './Person.js';

/** One person's page for the operator: the person, or the reason there is nothing to show. */
export const AdminUserPage = () => {
  const { current } = useAdminUserPage();

  return (
    <AdminPage
      title="פרטי משתמש"
      back={
        <Link to="/admin/users" className={textActionClassName('link', 'self-start -ms-2.5')}>
          לכל המשתמשים
        </Link>
      }
    >
      {current === null && <LoadingState />}

      {current?.state === 'failed' && <Alert tone="error">{current.message}</Alert>}

      {current?.state === 'loaded' && <Person detail={current.detail} />}
    </AdminPage>
  );
};
