#!/usr/bin/env python3
"""Generate progress.dai (kanban: To Do / In Progress / Done) from a JSON state file."""
import json, sys
from xml.sax.saxutils import quoteattr

state = json.load(open(sys.argv[1]))
out = sys.argv[2]

COLS = {"todo": -91, "doing": 69, "done": 229}
LABEL = {"todo": "To Do", "doing": "In Progress", "done": "Done"}

def attr(s):
    return quoteattr(s).replace("\n", "&#10;")

tasks, shapes = [], []
# lane header cards
for i, (k, x) in enumerate(COLS.items()):
    hid = f"lane_{k}"
    tasks.append(f'    <bpmn:task id="{hid}" name={attr("Lane: " + LABEL[k])} dai:type="dai.types.ai.rule" dai:stepType="rule" dai:content={attr("Cards below this header have status: " + LABEL[k] + ".")} />')
    shapes.append(f'      <bpmndi:BPMNShape id="{hid}_di" bpmnElement="{hid}"><dc:Bounds x="{x}" y="-82" width="140" height="50" /></bpmndi:BPMNShape>')

rows = {k: 0 for k in COLS}
for item in state["items"]:
    st = item["status"]
    y = -10 + rows[st] * 95
    rows[st] += 1
    content = f"Status: {LABEL[st]}\nPlan step: {item['plan']}\n{item.get('notes','')}".rstrip()
    tasks.append(f'    <bpmn:task id="{item["id"]}" name={attr(item["name"] + " [" + LABEL[st] + "]")} dai:type="dai.types.ai.context" dai:stepType="context" dai:content={attr(content)} />')
    shapes.append(f'      <bpmndi:BPMNShape id="{item["id"]}_di" bpmnElement="{item["id"]}"><dc:Bounds x="{COLS[st]}" y="{y}" width="140" height="80" /></bpmndi:BPMNShape>')

# decisions log card at the right
dec = "\n".join("- " + d for d in state["decisions"])
tasks.append(f'    <bpmn:task id="prog_decisions" name="Decisions and Deviations" dai:type="dai.types.ai.rule" dai:stepType="rule" dai:content={attr(dec)} />')
shapes.append('      <bpmndi:BPMNShape id="prog_decisions_di" bpmnElement="prog_decisions"><dc:Bounds x="409" y="-82" width="160" height="120" /></bpmndi:BPMNShape>')
log = "\n".join("- " + d for d in state["log"])
tasks.append(f'    <bpmn:task id="prog_log" name="Work Log" dai:type="dai.types.ai.context" dai:stepType="context" dai:content={attr(log)} />')
shapes.append('      <bpmndi:BPMNShape id="prog_log_di" bpmnElement="prog_log"><dc:Bounds x="409" y="60" width="160" height="120" /></bpmndi:BPMNShape>')

done = sum(1 for i in state["items"] if i["status"] == "done")
desc = f"Progress tracker for Re: The Moose (plan.dai). {done}/{len(state['items'])} plan steps done. Updated {state['updated']}."

xml = f'''<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:dai="https://dai.studio/schema/dai/1.0" id="Definitions_progress" targetNamespace="https://dai.studio/workflow">
  <bpmn:process id="Process_progress" name="Re: The Moose – Progress" isExecutable="false">
    <bpmn:extensionElements>
      <dai:workflowMeta description={attr(desc)} version="0.1.0">
        <dai:taskTypeEntry type="dai.types.ai.context" stepType="context" description="Background knowledge, grounding data, or reference material that informs downstream steps. Does not produce output itself — it shapes how the AI reasons." />
        <dai:taskTypeEntry type="dai.types.ai.rule" stepType="rule" description="A constraint, policy, or business rule the AI must respect and enforce throughout the workflow. Scope, priority, and enforcement level determine how strictly it applies." />
      </dai:workflowMeta>
    </bpmn:extensionElements>
{chr(10).join(tasks)}
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_progress">
    <bpmndi:BPMNPlane id="BPMNPlane_progress" bpmnElement="Process_progress">
{chr(10).join(shapes)}
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>
'''
open(out, "w").write(xml)
print(f"wrote {out}: {done}/{len(state['items'])} done")
