-- ============================================================================
-- ShopFlow — PostgreSQL rules & regulations (row-level security)
-- ============================================================================
-- The sandbox runs SQLite through Prisma, where the same owner-scoping is
-- enforced inside every server function (requireShopContext / requireAdmin).
-- On a production Postgres deployment, apply THIS file after `prisma db push`
-- (or the generated SQL migration) to add defense-in-depth at the database
-- level. The application connects as `shopflow_app`; role switching per
-- request (SET LOCAL app.user_id / app.shop_id) drives the policies.
--
-- Usage:
--   psql $DATABASE_URL -f prisma/postgres-rls.sql
--   (run as the database owner; then GRANT to the app role as shown below)
-- ============================================================================

-- ── 0. Helper: the current request's user/shop, set by the app per request ──
CREATE OR REPLACE FUNCTION app_user_id() RETURNS text AS $$
  SELECT NULLIF(current_setting('app.user_id', true), '')::text;
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION app_is_admin() RETURNS boolean AS $$
  SELECT COALESCE(current_setting('app.is_admin', true) = 'on', false);
$$ LANGUAGE sql STABLE;

-- ── 1. Enable RLS on every table ────────────────────────────────────────────
ALTER TABLE "User"            ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Session"         ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ShopMember"      ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Shop"            ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Product"         ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AgentProfile"    ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Flow"            ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Conversation"    ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Message"         ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Order"           ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ChannelEvent"    ENABLE ROW LEVEL SECURITY;
ALTER TABLE "OutboundMessage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Sheet"           ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SheetRow"        ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SystemSetting"   ENABLE ROW LEVEL SECURITY;

-- ── 2. Ownership helper: is the current user a member of this shop? ─────────
CREATE OR REPLACE FUNCTION app_is_shop_member(shop_id text) RETURNS boolean AS $$
  SELECT EXISTS (
    SELECT 1 FROM "ShopMember" m
    WHERE m."shopId" = shop_id AND m."userId" = app_user_id()
  );
$$ LANGUAGE sql STABLE SECURITY DEFINER;

-- ── 3. Users ────────────────────────────────────────────────────────────────
-- You read/update only your own row; admins see everything. Signup (INSERT)
-- is allowed for the self row; role changes are admin-only (enforced by app +
-- a trigger guard below).
CREATE POLICY users_self_select ON "User"
  FOR SELECT USING (id = app_user_id() OR app_is_admin());
CREATE POLICY users_self_update ON "User"
  FOR UPDATE USING (id = app_user_id() OR app_is_admin())
  WITH CHECK (id = app_user_id() OR app_is_admin());
CREATE POLICY users_admin_delete ON "User"
  FOR DELETE USING (app_is_admin());

-- Prevent privilege escalation: non-admins can never write the admin role.
CREATE OR REPLACE FUNCTION guard_user_role() RETURNS trigger AS $$
BEGIN
  IF app_is_admin() THEN RETURN NEW; END IF;
  IF NEW."role" <> 'user' OR NEW."suspended" IS TRUE THEN
    RAISE EXCEPTION 'only admins may change role or suspension';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_guard_user_role
  BEFORE UPDATE ON "User"
  FOR EACH ROW EXECUTE FUNCTION guard_user_role();

-- ── 4. Sessions ─────────────────────────────────────────────────────────────
CREATE POLICY sessions_self ON "Session"
  FOR ALL USING ("userId" = app_user_id() OR app_is_admin())
  WITH CHECK ("userId" = app_user_id() OR app_is_admin());

-- ── 5. Shop membership ──────────────────────────────────────────────────────
CREATE POLICY members_read_own ON "ShopMember"
  FOR SELECT USING ("userId" = app_user_id() OR app_is_admin()
                    OR app_is_shop_member("shopId"));
CREATE POLICY members_write ON "ShopMember"
  FOR ALL USING (app_is_admin()) WITH CHECK (app_is_admin());

-- ── 6. Shops: private to members; published shops world-readable ────────────
CREATE POLICY shops_public_read ON "Shop"
  FOR SELECT USING (published = true OR app_is_shop_member(id) OR app_is_admin());
CREATE POLICY shops_member_write ON "Shop"
  FOR UPDATE USING (app_is_shop_member(id) OR app_is_admin())
  WITH CHECK (app_is_shop_member(id) OR app_is_admin());
CREATE POLICY shops_admin_delete ON "Shop"
  FOR DELETE USING (app_is_admin());

-- ── 7. Shop-scoped children (catalog, agent, flows, inbox, orders, sheets) ──
-- Public read only when the parent shop is published (mini shop pages);
-- full read/write for the owning shop; admins inherit.

CREATE POLICY products_public_read ON "Product"
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM "Shop" s WHERE s.id = "shopId" AND (s.published OR app_is_shop_member(s.id)))
    OR app_is_admin()
  );
CREATE POLICY products_member_write ON "Product"
  FOR ALL USING (app_is_shop_member("shopId") OR app_is_admin())
  WITH CHECK (app_is_shop_member("shopId") OR app_is_admin());

CREATE POLICY agent_profile_scoped ON "AgentProfile"
  FOR ALL USING (app_is_shop_member("shopId") OR app_is_admin())
  WITH CHECK (app_is_shop_member("shopId") OR app_is_admin());

CREATE POLICY flows_scoped ON "Flow"
  FOR ALL USING (app_is_shop_member("shopId") OR app_is_admin())
  WITH CHECK (app_is_shop_member("shopId") OR app_is_admin());

CREATE POLICY conversations_scoped ON "Conversation"
  FOR ALL USING (app_is_shop_member("shopId") OR app_is_admin())
  WITH CHECK (app_is_shop_member("shopId") OR app_is_admin());

CREATE POLICY messages_scoped ON "Message"
  FOR ALL USING (
    app_is_admin()
    OR EXISTS (
      SELECT 1 FROM "Conversation" c
      WHERE c.id = "conversationId" AND app_is_shop_member(c."shopId")
    )
  )
  WITH CHECK (
    app_is_admin()
    OR EXISTS (
      SELECT 1 FROM "Conversation" c
      WHERE c.id = "conversationId" AND app_is_shop_member(c."shopId")
    )
  );

CREATE POLICY orders_scoped ON "Order"
  FOR ALL USING (app_is_shop_member("shopId") OR app_is_admin())
  WITH CHECK (app_is_shop_member("shopId") OR app_is_admin());

CREATE POLICY events_scoped ON "ChannelEvent"
  FOR ALL USING (app_is_shop_member("shopId") OR app_is_admin())
  WITH CHECK (app_is_shop_member("shopId") OR app_is_admin());

CREATE POLICY outbound_scoped ON "OutboundMessage"
  FOR ALL USING (app_is_shop_member("shopId") OR app_is_admin())
  WITH CHECK (app_is_shop_member("shopId") OR app_is_admin());

CREATE POLICY sheets_scoped ON "Sheet"
  FOR ALL USING (app_is_shop_member("shopId") OR app_is_admin())
  WITH CHECK (app_is_shop_member("shopId") OR app_is_admin());

CREATE POLICY sheet_rows_scoped ON "SheetRow"
  FOR ALL USING (
    app_is_admin()
    OR EXISTS (SELECT 1 FROM "Sheet" sh WHERE sh.id = "sheetId" AND app_is_shop_member(sh."shopId"))
  )
  WITH CHECK (
    app_is_admin()
    OR EXISTS (SELECT 1 FROM "Sheet" sh WHERE sh.id = "sheetId" AND app_is_shop_member(sh."shopId"))
  );

-- ── 8. Platform settings: admins only ───────────────────────────────────────
CREATE POLICY settings_admin_only ON "SystemSetting"
  FOR ALL USING (app_is_admin()) WITH CHECK (app_is_admin());

-- ── 9. Least privilege for the application role ─────────────────────────────
-- (adjust the role name to your deployment; Prisma uses the connection user)
-- REVOKE ALL ON ALL TABLES IN SCHEMA public FROM shopflow_app;
-- GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO shopflow_app;
-- GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO shopflow_app;
