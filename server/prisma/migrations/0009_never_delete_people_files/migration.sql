-- P6 review: people, files, departments and categories are history too (D-18). Leavers are
-- deactivated, never deleted; a file's record stays even if the upload is later replaced.
CREATE TRIGGER "User_no_delete" BEFORE DELETE ON "User" FOR EACH ROW EXECUTE FUNCTION forbid_history_change();
CREATE TRIGGER "Attachment_no_delete" BEFORE DELETE ON "Attachment" FOR EACH ROW EXECUTE FUNCTION forbid_history_change();
CREATE TRIGGER "Department_no_delete" BEFORE DELETE ON "Department" FOR EACH ROW EXECUTE FUNCTION forbid_history_change();
CREATE TRIGGER "AssetCategory_no_delete" BEFORE DELETE ON "AssetCategory" FOR EACH ROW EXECUTE FUNCTION forbid_history_change();
