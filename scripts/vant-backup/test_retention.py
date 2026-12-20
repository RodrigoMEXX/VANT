import unittest
from retention_drive import may_trash

class RetentionTest(unittest.TestCase):
    def test_revalidates_id_parent_name_type_and_state(self):
        wanted={"id":"qa_opaque_id","name":"expected.age","parents":["qa_folder"],
                "trashed":False,"mimeType":"application/octet-stream"}
        params=(wanted["id"],wanted["name"],"qa_folder")
        self.assertTrue(may_trash(wanted,*params))
        for change in ({"id":"other"},{"name":"other"},{"parents":["other"]},
                       {"trashed":True},{"mimeType":"application/vnd.google-apps.shortcut"}):
            self.assertFalse(may_trash(dict(wanted,**change),*params))

if __name__=="__main__":
    unittest.main()
