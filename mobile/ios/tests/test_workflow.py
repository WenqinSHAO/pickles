"""Structural checks; these cannot substitute for importing on an Apple device."""

import plistlib
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from build_shortcut import build


def walk(node):
    if isinstance(node, dict):
        yield node
        for item in node.values():
            yield from walk(item)
    elif isinstance(node, list):
        for item in node:
            yield from walk(item)


class WorkflowTests(unittest.TestCase):
    def setUp(self):
        self.workflow = build()
        self.actions = self.workflow["WFWorkflowActions"]

    def test_explicit_safari_input_and_no_page_credentials(self):
        self.assertEqual(self.workflow["WFWorkflowInputContentItemClasses"],
                         ["WFSafariWebPageContentItem"])
        self.assertEqual(self.workflow["WFWorkflowTypes"], ["ActionExtension"])
        script = next(a["WFWorkflowActionParameters"] for a in self.actions
                      if a["WFWorkflowActionIdentifier"].endswith("runjavascriptonwebpage"))
        self.assertEqual(script["WFInput"]["Value"], {"Type": "ExtensionInput"})
        self.assertNotIn("Bearer", script["WFJavaScript"])
        self.assertNotIn("api.github.com", script["WFJavaScript"])
        self.assertEqual([v for v in walk(script) if "OutputUUID" in v], [])

    def test_import_questions_and_blank_token(self):
        questions = self.workflow["WFWorkflowImportQuestions"]
        self.assertEqual(len(questions), 3)
        for question in questions:
            action = self.actions[question["ActionIndex"]]
            self.assertTrue(action["WFWorkflowActionIdentifier"].endswith("gettext"))
            self.assertIn(question["ParameterKey"], action["WFWorkflowActionParameters"])
        token = self.actions[questions[2]["ActionIndex"]]["WFWorkflowActionParameters"]
        self.assertEqual(token["WFTextActionText"], "")

    def test_no_dangling_or_forward_output_references(self):
        seen = set()
        for action in self.actions:
            params = action["WFWorkflowActionParameters"]
            for ref in walk(params):
                if "OutputUUID" in ref:
                    self.assertIn(ref["OutputUUID"], seen)
            if "UUID" in params:
                self.assertNotIn(params["UUID"], seen)
                seen.add(params["UUID"])

    def test_upload_and_copy_have_separate_branches_and_success_is_gated(self):
        menu = [a["WFWorkflowActionParameters"] for a in self.actions
                if a["WFWorkflowActionIdentifier"].endswith("choosefrommenu")]
        self.assertEqual(menu[0]["WFMenuItems"],
                         ["Copy to clipboard", "Send to GitHub", "Cancel"])
        ids = [a["WFWorkflowActionIdentifier"].split(".")[-1] for a in self.actions]
        self.assertEqual(ids.count("downloadurl"), 1)
        index = ids.index("downloadurl")
        self.assertEqual(self.actions[index]["WFWorkflowActionParameters"]["WFHTTPMethod"], "PUT")
        self.assertEqual(ids[index + 1:index + 4],
                         ["getvalueforkey", "getvalueforkey", "conditional"])
        self.assertEqual(self.actions[index + 2]["WFWorkflowActionParameters"]["WFDictionaryKey"], "sha")

    def test_binary_plist_roundtrip(self):
        self.assertEqual(plistlib.loads(plistlib.dumps(self.workflow, fmt=plistlib.FMT_BINARY)),
                         self.workflow)


if __name__ == "__main__":
    unittest.main()
