"""Executable authorization and challenge-gate tests for SourcePulse."""

import json
from pathlib import Path


CONTRACT = str(Path(__file__).resolve().parents[1] / "contracts" / "SourcePulse.py")


def _create_snapshot(contract):
    watch_id = contract.create_watchlist(
        "Runtime security notes",
        "changelog",
        ["https://example.com/changelog"],
        ["Detect removed guarantees", "Detect security changes"],
        ["Breaking behavior", "Security impact"],
        70,
        20,
    )
    contract.activate_watchlist(watch_id)
    snapshot_id = contract.submit_snapshot(
        watch_id,
        "https://example.com/changelog",
        "The release changes signature validation behavior.",
        ["https://example.org/advisory"],
    )
    return watch_id, snapshot_id


def test_snapshot_assessment_is_watch_owner_only(deploy, direct_vm, direct_alice, direct_bob):
    direct_vm.sender = direct_alice
    contract = deploy(CONTRACT)
    watch_id, snapshot_id = _create_snapshot(contract)

    direct_vm.sender = direct_bob
    with direct_vm.expect_revert("record_operator_only"):
        contract.assess_snapshot(watch_id, snapshot_id)


def test_open_challenge_blocks_watch_resolution(deploy, direct_vm, direct_alice, direct_bob):
    direct_vm.sender = direct_alice
    contract = deploy(CONTRACT)
    watch_id, snapshot_id = _create_snapshot(contract)
    direct_vm.mock_llm(
        r"You are SourcePulse",
        json.dumps({
            "verdict": "risky",
            "changeScore": 82,
            "riskScore": 91,
            "severity": "high",
            "changeSummary": "Signature validation changed in a security-sensitive path.",
            "importantChanges": ["Validation behavior"],
            "riskFlags": ["SECURITY_CHANGE"],
            "recommendedActions": ["Review migration guidance"],
            "reasoningDigest": "The advisory confirms the change.",
        }),
    )
    contract.assess_snapshot(watch_id, snapshot_id)

    direct_vm.sender = direct_bob
    contract.challenge_snapshot(
        watch_id,
        snapshot_id,
        "The advisory was withdrawn after publication.",
        ["https://example.net/correction"],
    )

    direct_vm.sender = direct_alice
    with direct_vm.expect_revert("open_filing_blocks_finalize"):
        contract.resolve_watchlist(watch_id)
