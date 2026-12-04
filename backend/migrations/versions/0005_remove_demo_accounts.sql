DELETE FROM user_accounts
WHERE (email = 'citizen@example.test' AND role = 'citizen')
   OR (email = 'rescue@example.test' AND role = 'rescue')
   OR (email = 'admin@example.test' AND role = 'admin');
