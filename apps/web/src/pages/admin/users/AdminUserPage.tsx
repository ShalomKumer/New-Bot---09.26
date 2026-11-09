import { Link } from 'react-router';
import { Alert } from '../../../components/ui/Alert.js';
import { Layout } from '../../../components/layout/Layout.js';
import { LoadingState } from '../../../components/ui/LoadingState.js';
import { useAdminUserPage } from './useAdminUserPage.js';
import { Person } from './Person.js';

/** One person's page for the operator: the person, or the reason there is nothing to show. */
export const AdminUserPage = () => {
  const { current } = useAdminUserPage();

  return (
    <Layout title="פרטי משתמש" maxWidth="lg">
      <Link
        to="/admin/users"
        className="self-start rounded-full text-sm font-medium text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
      >
        לכל המשתמשים
      </Link>

      {current === null && <LoadingState />}

      {current?.state === 'failed' && <Alert tone="error">{current.message}</Alert>}

      {current?.state === 'loaded' && <Person detail={current.detail} />}
    </Layout>
  );
};
