# Kết quả kiểm thử theo kế hoạch v3

Cập nhật ngày 26/12/2026. Chạy lại bằng `make test`. Dữ liệu là HSMT và công ty giả lập; chưa có người ngoài nhóm phát triển kiểm tra.

- **PASS:** có test tự động đi qua đúng tình huống.
- **PARTIAL:** mới kiểm được một phần, phần thiếu ghi ở cột cuối.
- **NOT_RUN:** chưa kiểm.

| Mã | Kết quả | Test | Ghi chú |
|---|---|---|---|
| T-01 | PASS | `test_uploaded_tender_is_read_then_waits_for_human` | HSMT giả lập, bộ đọc theo mẫu câu |
| T-02 | PASS | `test_new_requirements_become_tasks_without_fake_hours` | |
| T-03 | NOT_RUN | | Cần mô hình embedding và khóa API. Hiện chỉ ghép theo loại yêu cầu |
| T-04 | PASS | `test_similar_words_are_not_enough`, `test_merge_is_refused_for_different_documents` | |
| T-05 | PASS | `test_failed_member_blocks_group_until_removed` | |
| T-06 | PASS | `test_different_products_are_separate`, `test_specs_come_from_one_product_only` | |
| T-07 | PASS | `test_full_partial_and_fixture_hours`, `test_shared_output_is_made_once_and_checked_per_tender` | |
| T-08 | PASS | `test_partial_reuse_keeps_a_part_per_tender` | |
| T-09 | PASS | `test_new_requirements_become_tasks_without_fake_hours` | |
| T-10 | PASS | `test_uneconomic_group_is_refused`, `test_solver_picks_the_cheaper_way` | |
| T-11 | PASS | `test_main_plan_only_takes_qualified_tenders` | |
| T-12 | PASS | `test_manual_group_goes_through_the_same_gates`, `test_merge_unknown_requirements_still_needs_evidence` | |
| T-13 | PASS | `test_rerun_keeps_decisions_and_change_makes_stale` | |
| T-14 | PASS | `test_main_plan_only_takes_qualified_tenders` | |
| T-15 | PASS | `test_new_evidence_verifies_the_accepted_remedy`, `test_authorization_letter_unblocks_t3` | |
| T-16 | PASS | `test_better_specs_do_not_hide_a_failed_warranty` | |
| T-17 | PASS | `test_main_plan_only_takes_qualified_tenders` | 90 giờ còn 66,5 giờ, 2 thành 3 gói |
| T-18 | PASS | `test_two_bids_shared_and_separate_hours` | Dùng bộ số minh họa của kế hoạch. Với định mức của T1, T2 trong demo thì làm chung hết 49 giờ 20 phút |
| T-19 | PASS | `test_checker_finds_each_problem`, `test_no_capacity_selects_nothing` | |
| T-20 | PASS | `test_delivery_gate_is_separate_from_hours` | Vẫn duyệt được nếu người quản lý ghi lý do |
| T-21 | PASS | `test_overdue_bid_takes_no_capacity`, `test_main_plan_only_takes_qualified_tenders` | |
| T-22 | PARTIAL | `test_delivery_gate_is_separate_from_hours` | Đổi khả năng giao thì kế hoạch hết hiệu lực. Đổi giờ của đội chưa làm kế hoạch đã duyệt hết hiệu lực |
| T-23 | PASS | `test_shared_output_is_made_once_and_checked_per_tender`, `test_time_is_counted_once_per_kind` | |
| T-24 | PASS | `test_adaptation_can_be_edited_when_confirming` | Nội dung soạn theo mẫu, chưa phải AI soạn |
| T-25 | PASS | `test_expert_work_is_never_done_by_the_system` | |
| T-26 | PASS | `test_one_tender_can_fail_without_blocking_the_others` | |
| T-27 | PASS | `test_changed_evidence_makes_downstream_stale`, `test_submitted_bid_is_frozen` | |
| T-28 | PASS | `test_evidence_is_not_preparation` | |
| T-29 | PASS | `test_missing_quote_and_placeholder_block`, `test_broken_quote_blocks_until_fixed` | |
| T-30 | PASS | `test_ai_rewrite_must_keep_sources_and_numbers`, `test_rewrite_refuses_gaps_and_submitted_bids` | AI được giả lập trong test |
| T-31 | PASS | `test_verified_output_is_reused_after_restart` | |
| T-32 | PASS | `test_ai_failure_falls_back_and_says_why` | Câu viết sẵn cho demo không gắn nhãn trên giao diện, chỉ ghi trong tài liệu |
| T-33 | PASS | `test_shared_output_is_made_once_and_checked_per_tender` | |
| T-34 | PARTIAL | `test_only_managers_approve`, `test_only_managers_decide_and_rejection_needs_reason` | Có kiểm tra vai. Chưa có đăng nhập và tách dữ liệu giữa các công ty |
| T-35 | PASS | `test_metrics_follow_the_demo`, `test_time_is_counted_once_per_kind` | |
| T-36 | PASS | `test_exports_say_draft_until_approved`, `test_submitted_bid_is_frozen` | |

## Đo bộ đọc theo mẫu câu

Chạy bằng `make eval`, không dùng AI.

| Bộ dữ liệu | Kết quả | Ý nghĩa |
|---|---|---|
| 5 HSMT giả lập | 45/45 yêu cầu | Chỉ để phát hiện lỗi mới. Bộ đọc và các HSMT này được viết cho khớp nhau |
| 23 câu diễn đạt khác, tự viết | Đúng 12, bỏ sót 10, đọc sai 1 | Bộ đọc bỏ sót khi HSMT không dùng đúng từ quen, ví dụ "bộ nhớ trong" thay cho "RAM" |
| 3 câu không liên quan | Không nhận nhầm câu nào | Mẫu quá nhỏ để kết luận |

Chưa đo trên HSMT thật và chưa đo khi có AI.
