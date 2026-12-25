# Đề bài: Hệ thống hỗ trợ và tối ưu hoạt động đấu thầu – BidScale AI

*Đề bài được viết bằng ngôn ngữ tự nhiên dưới góc nhìn của stakeholder, mô tả nhu cầu và hành vi mong muốn của toàn bộ hệ thống, chưa đi sâu vào thiết kế kỹ thuật. Những điểm chưa rõ sẽ được xử lý trong bảng giả định sau khi thống nhất yêu cầu.*

## Nội dung đề bài

Một công ty phát triển phần mềm được yêu cầu xây dựng hệ thống **BidScale AI**, nhằm hỗ trợ doanh nghiệp tiếp cận nhiều cơ hội đấu thầu hơn, nâng cao khả năng thắng thầu mà không cần gia tăng tương ứng nguồn lực. Hệ thống hướng đến các doanh nghiệp thường xuyên tham gia đấu thầu, trước mắt tập trung vào doanh nghiệp vừa và nhỏ cung cấp thiết bị công nghệ thông tin, viễn thông và giải pháp tích hợp hệ thống.

Hiện nay, để tham gia một gói thầu, doanh nghiệp phải thực hiện nhiều công việc như tìm kiếm cơ hội, đọc và phân tích hồ sơ mời thầu, đánh giá năng lực đáp ứng, xây dựng phương án kỹ thuật, tổng hợp tài liệu minh chứng, chuẩn bị báo giá và kiểm tra hồ sơ trước khi nộp. Khi số lượng cơ hội tăng lên, khối lượng công việc cũng tăng theo, mặc dù nhiều công việc có tính tương đồng hoặc đã từng được thực hiện trước đó. Điều này khiến doanh nghiệp có thể phải bỏ qua những cơ hội phù hợp hoặc đối mặt với nguy cơ giảm chất lượng hồ sơ do nguồn lực hạn chế.

**BidScale AI được xây dựng nhằm tối ưu toàn bộ quá trình này, thay vì chỉ hỗ trợ doanh nghiệp chuẩn bị từng hồ sơ dự thầu một cách độc lập.**

### 1. Quản lý thông tin và năng lực doanh nghiệp

Để sử dụng hệ thống, doanh nghiệp cần tạo một không gian làm việc riêng và đăng ký tài khoản cho các nhân sự tham gia hoạt động đấu thầu. Người quản trị có thể phân quyền cho từng thành viên dựa trên vai trò và trách nhiệm của họ, chẳng hạn như người quản lý đấu thầu, nhân viên chuẩn bị hồ sơ, chuyên gia kỹ thuật, nhân viên tài chính và người có thẩm quyền phê duyệt.

Doanh nghiệp cung cấp các thông tin liên quan đến năng lực hiện có, bao gồm hồ sơ pháp lý, báo cáo tài chính, danh mục sản phẩm, thông số kỹ thuật, chứng chỉ, năng lực nhân sự, hợp đồng tương tự, nhà cung cấp, đối tác và hồ sơ dự thầu trước đây.

Hệ thống ứng dụng AI để đọc, phân loại, trích xuất và tổ chức các thông tin này thành một kho tri thức tập trung của doanh nghiệp. Mỗi thông tin năng lực cần được liên kết với tài liệu minh chứng tương ứng. Người dùng có thể kiểm tra, chỉnh sửa, bổ sung hoặc xác nhận thông tin do AI trích xuất.

Các tài liệu cần được quản lý theo phiên bản, thời hạn hiệu lực và phạm vi áp dụng để tránh sử dụng thông tin đã hết hạn hoặc không còn chính xác.

Bên cạnh đó, doanh nghiệp cần khai báo các nguồn lực dành cho hoạt động đấu thầu, bao gồm nhân sự, chuyên môn, thời gian làm việc khả dụng, công việc đang đảm nhận và các giới hạn về ngân sách hoặc năng lực thực hiện hợp đồng.

### 2. Tìm kiếm và tiếp nhận cơ hội đấu thầu

Hệ thống hỗ trợ doanh nghiệp tìm kiếm, tiếp nhận và quản lý các cơ hội đấu thầu từ những nguồn dữ liệu được phép sử dụng. Người dùng cũng có thể chủ động tải hồ sơ mời thầu lên hệ thống hoặc nhập thông tin gói thầu theo cách thủ công.

Các cơ hội đấu thầu được tổ chức theo những thông tin như lĩnh vực, bên mời thầu, giá trị gói thầu, phạm vi công việc, địa điểm thực hiện và thời hạn nộp hồ sơ.

Dựa trên lĩnh vực hoạt động, sản phẩm, năng lực và kinh nghiệm của doanh nghiệp, hệ thống có thể đề xuất những cơ hội có tiềm năng phù hợp, đồng thời giải thích lý do đề xuất.

Khi hồ sơ mời thầu được sửa đổi hoặc bổ sung, hệ thống cần ghi nhận những thay đổi và thông báo cho người dùng nếu các thay đổi này ảnh hưởng đến kết quả đánh giá hoặc hồ sơ đang được chuẩn bị.

### 3. Phân tích và đánh giá khả năng tham gia đấu thầu

Sau khi tiếp nhận hồ sơ mời thầu, hệ thống sử dụng AI để đọc và phân tích nội dung, phân rã hồ sơ thành các yêu cầu cụ thể liên quan đến pháp lý, năng lực, kinh nghiệm, kỹ thuật, tài chính và thực hiện hợp đồng.

Hệ thống cần xác định đâu là yêu cầu bắt buộc, yêu cầu được sử dụng để chấm điểm và yêu cầu cần được người có chuyên môn làm rõ.

Từng yêu cầu được đối chiếu với năng lực hiện có của doanh nghiệp để xác định mức độ đáp ứng. Hệ thống phải chỉ ra các yêu cầu đã đáp ứng, chưa đáp ứng, đáp ứng một phần hoặc chưa đủ thông tin để kết luận, đồng thời cung cấp tài liệu minh chứng và lý do đánh giá.

Đối với các yêu cầu chưa được đáp ứng, hệ thống cần xác định nguyên nhân và hỗ trợ doanh nghiệp tìm phương án giải quyết. Chẳng hạn, doanh nghiệp có thể đang thiếu tài liệu minh chứng mặc dù có đủ năng lực thực tế, chưa tìm được cấu hình sản phẩm phù hợp hoặc chưa xác định được nguồn lực có thể huy động.

AI có thể hỗ trợ tìm kiếm tài liệu trong kho tri thức, đề xuất sản phẩm thay thế, tìm kiếm phương án kỹ thuật hoặc đề xuất huy động nguồn lực bổ sung nếu điều kiện gói thầu cho phép.

Sau khi đánh giá, hệ thống đề xuất doanh nghiệp nên tham gia, tham gia có điều kiện hoặc không tham gia gói thầu. Quyết định cuối cùng thuộc về người có thẩm quyền của doanh nghiệp.

### 4. Phát hiện và tối ưu công việc giữa nhiều gói thầu

Thông thường, doanh nghiệp phải chuẩn bị riêng biệt từng hồ sơ dự thầu, mặc dù nhiều gói thầu có thể yêu cầu cùng một loại chứng chỉ, hồ sơ năng lực, thông số sản phẩm, phương án kỹ thuật hoặc tài liệu minh chứng.

BidScale AI cần hỗ trợ phân tích đồng thời nhiều hồ sơ mời thầu, xác định các công việc cần thực hiện và phát hiện những yêu cầu hoặc tác vụ có khả năng xử lý chung.

Hệ thống phân biệt giữa công việc có thể dùng chung hoàn toàn, công việc có thể dùng chung một phần và công việc phải thực hiện riêng cho từng gói thầu.

Đối với những công việc có thể dùng chung, hệ thống cho phép doanh nghiệp thực hiện một lần và sử dụng kết quả cho nhiều hồ sơ phù hợp. Đối với những công việc chỉ tương đồng một phần, hệ thống hỗ trợ xây dựng nội dung cơ sở dùng chung và xác định những phần cần điều chỉnh riêng.

Việc tái sử dụng phải được kiểm tra dựa trên các điều kiện cụ thể của từng gói thầu. Các yêu cầu tương đồng về nội dung không mặc nhiên được xem là có thể sử dụng cùng một kết quả.

Hệ thống cần tính toán khối lượng công việc trước và sau khi áp dụng khả năng dùng chung, từ đó xác định lượng nguồn lực có thể tiết kiệm được.

### 5. Lựa chọn danh mục gói thầu và tối ưu nguồn lực

Do nguồn lực của doanh nghiệp có giới hạn, không phải tất cả cơ hội phù hợp đều có thể được thực hiện đồng thời.

Hệ thống cần ước tính nguồn lực cần thiết để chuẩn bị từng hồ sơ, bao gồm thời gian xử lý, chuyên môn cần thiết, thời gian kiểm duyệt và các công việc cần hoàn thành trước thời hạn nộp thầu.

Dựa trên những thông tin này, hệ thống đề xuất danh mục gói thầu mà doanh nghiệp có thể theo đuổi trong phạm vi nguồn lực khả dụng.

Khi lựa chọn danh mục, hệ thống không chỉ xem xét giá trị và khối lượng công việc của từng gói thầu riêng lẻ mà còn xem xét lợi ích từ việc xử lý nhiều gói thầu cùng nhau. Ví dụ, một nhóm gói thầu có nhiều công việc tương đồng có thể được ưu tiên nếu việc xử lý chung giúp doanh nghiệp tiết kiệm đáng kể nguồn lực mà vẫn đạt mục tiêu kinh doanh.

Doanh nghiệp có thể lựa chọn mục tiêu tối ưu, chẳng hạn như tối đa hóa số lượng hồ sơ khả thi hoặc tối đa hóa giá trị kinh tế kỳ vọng trong phạm vi ngân sách và nguồn lực.

Hệ thống cũng cần hỗ trợ mô phỏng các phương án khác nhau khi số lượng cơ hội, thời hạn, nguồn lực hoặc mục tiêu kinh doanh thay đổi.

Người quản lý có thể xem xét, điều chỉnh và phê duyệt danh mục được đề xuất trước khi triển khai.

### 6. Tự động hóa và điều phối quá trình chuẩn bị hồ sơ

Sau khi danh mục gói thầu được lựa chọn, hệ thống xây dựng danh sách công việc cần thực hiện, xác định người phụ trách, mức độ ưu tiên và thời hạn hoàn thành.

Các công việc được phân loại dựa trên độ phức tạp, mức độ rủi ro và khả năng tự động hóa.

Đối với công việc tiêu chuẩn đã có đủ thông tin và tài liệu minh chứng, AI có thể tự động chuẩn bị kết quả. Đối với công việc cần điều chỉnh, AI hỗ trợ tạo bản nháp để nhân viên kiểm tra. Đối với những công việc phức tạp, chưa đủ dữ liệu hoặc cần quyết định chuyên môn, hệ thống chuyển công việc đến người phù hợp.

Khi chuyển công việc cho nhân sự, hệ thống cần cung cấp yêu cầu gốc, thông tin đã phân tích, tài liệu liên quan và kết quả mong muốn để hạn chế việc nhân sự phải nghiên cứu lại từ đầu.

Người quản lý có thể theo dõi tiến độ, điều chỉnh phân công, kiểm tra khối lượng công việc và nhận cảnh báo khi có nguy cơ quá tải hoặc không hoàn thành đúng thời hạn.

Hệ thống cần ghi nhận thời gian thực tế mà nhân sự sử dụng để thực hiện, kiểm tra và chỉnh sửa công việc nhằm đánh giá hiệu quả sử dụng nguồn lực.

### 7. Chuẩn bị, kiểm tra và hoàn thiện hồ sơ dự thầu

Hệ thống hỗ trợ doanh nghiệp xây dựng danh sách tài liệu cần chuẩn bị, bảng đối chiếu yêu cầu kỹ thuật, hồ sơ năng lực, phương án kỹ thuật và các nội dung dự thầu khác dựa trên hồ sơ mời thầu và dữ liệu doanh nghiệp.

Các kết quả công việc dùng chung và tài liệu đã được xác minh có thể được sử dụng để chuẩn bị nhiều hồ sơ, trong khi các nội dung đặc thù cần được điều chỉnh riêng cho từng gói.

Trong quá trình chuẩn bị hồ sơ, hệ thống cần kiểm tra mức độ đáp ứng các yêu cầu, phát hiện tài liệu còn thiếu, thông tin không nhất quán, sai lệch thông số kỹ thuật, chứng chỉ hết hiệu lực và những nội dung chưa có minh chứng.

Khi phát hiện vấn đề, hệ thống cần thông báo vị trí, nguyên nhân, mức độ nghiêm trọng và đề xuất phương án khắc phục nếu có đủ căn cứ.

Hệ thống không được tự tạo thông tin sai lệch về năng lực, kinh nghiệm, chứng chỉ hoặc các cam kết của doanh nghiệp nhằm đáp ứng yêu cầu gói thầu.

Hồ sơ chỉ được xác nhận sẵn sàng để nộp sau khi các vấn đề nghiêm trọng đã được xử lý và người có thẩm quyền hoàn tất việc phê duyệt. Doanh nghiệp có thể xuất các tài liệu đã được chuẩn bị để thực hiện việc nộp thầu theo quy trình phù hợp.

### 8. Theo dõi kết quả và tích lũy tri thức

Sau khi hồ sơ được nộp, hệ thống cho phép doanh nghiệp ghi nhận trạng thái, kết quả đấu thầu và các phản hồi hoặc yêu cầu làm rõ từ bên mời thầu.

Dựa trên thông tin có sẵn, hệ thống hỗ trợ phân tích nguyên nhân thắng thầu, không thắng thầu hoặc bị loại. Các nguyên nhân có minh chứng cần được phân biệt với những nhận định hoặc giả thuyết do AI đề xuất.

Những tài liệu, phương án kỹ thuật, cách giải quyết vấn đề và kinh nghiệm đã được người có chuyên môn xác minh sẽ được bổ sung vào kho tri thức của doanh nghiệp.

Khi tiếp nhận các cơ hội mới, hệ thống sử dụng kho tri thức đã được cập nhật để nâng cao hiệu quả đánh giá năng lực, phát hiện công việc có thể tái sử dụng và giảm thời gian chuẩn bị hồ sơ.

Qua đó, doanh nghiệp hình thành một vòng lặp cải thiện liên tục: càng tích lũy nhiều kinh nghiệm có thể tái sử dụng, doanh nghiệp càng có khả năng xử lý thêm các cơ hội mà không cần tăng tương ứng nguồn lực.

### 9. Theo dõi hiệu quả hoạt động đấu thầu

Hệ thống cung cấp thông tin tổng quan về hoạt động đấu thầu của doanh nghiệp, bao gồm số lượng cơ hội được phát hiện, số cơ hội đủ điều kiện, số hồ sơ đang chuẩn bị, số hồ sơ đã nộp và kết quả đấu thầu.

Bên cạnh đó, hệ thống cần theo dõi lượng nguồn lực khả dụng, lượng nguồn lực đã sử dụng, số lượng công việc được tái sử dụng, thời gian chuẩn bị trung bình trên mỗi hồ sơ và lượng nguồn lực tiết kiệm được.

Doanh nghiệp có thể sử dụng những thông tin này để đánh giá hiệu quả của hệ thống, điều chỉnh chiến lược lựa chọn gói thầu và cải thiện năng lực cạnh tranh.

Các số liệu thực tế, số liệu ước tính và số liệu mô phỏng phải được phân biệt rõ ràng.

### 10. Yêu cầu chung đối với hệ thống

Toàn bộ quá trình sử dụng BidScale AI được thực hiện thông qua ứng dụng web, ưu tiên trải nghiệm trên máy tính để phù hợp với đặc thù đọc, phân tích, đối chiếu và quản lý nhiều tài liệu.

Do hệ thống xử lý các thông tin kinh doanh nhạy cảm, dữ liệu của từng doanh nghiệp phải được bảo mật, cách ly và kiểm soát truy cập theo quyền hạn của người dùng.

Hệ thống cần đảm bảo tính chính xác, nhất quán và khả năng truy vết của các kết quả AI. Trong trường hợp không đủ thông tin hoặc không thể đưa ra kết luận đáng tin cậy, hệ thống cần thông báo cho người dùng và yêu cầu xác minh thay vì tự suy đoán.

Hệ thống ưu tiên khai thác các công nghệ thuộc hệ sinh thái VNPT AI, đồng thời có thể kết hợp các công nghệ bên ngoài và thuật toán phù hợp để nâng cao hiệu quả xử lý tài liệu, tìm kiếm ngữ nghĩa, phát hiện công việc tương đồng và tối ưu nguồn lực.

Các quyết định quan trọng liên quan đến việc tham gia đấu thầu, xác nhận năng lực, giá dự thầu, cam kết thương mại và phê duyệt hồ sơ cuối cùng vẫn thuộc trách nhiệm của người có thẩm quyền trong doanh nghiệp.

---

## Tổng quan luồng hoạt động theo đề bài

```mermaid
flowchart TD
    A["Company Data<br/>Năng lực, tài liệu, nguồn lực"] --> C
    B["Tender Data<br/>Cơ hội, yêu cầu, điều kiện"] --> C
    C["01. Discover & Understand<br/>Tìm kiếm cơ hội và phân tích hồ sơ mời thầu"] --> D
    D["02. Match & Qualify<br/>Đánh giá khả năng đáp ứng và xử lý capability gap"] --> E
    E["03. Consolidate<br/>Phát hiện công việc có thể xử lý chung giữa nhiều gói thầu"] --> F
    F["04. Optimize<br/>Lựa chọn danh mục và phân bổ nguồn lực"] --> G
    G["05. Execute<br/>AI tự động hóa và điều phối nhân sự"] --> H
    H["06. Validate & Submit<br/>Kiểm tra, phê duyệt và hoàn thiện hồ sơ"] --> I
    I["07. Learn & Enrich<br/>Phân tích kết quả và tích lũy tri thức"] --> J
    J["Enterprise Bid Memory<br/>Quay lại hỗ trợ các cơ hội đấu thầu tiếp theo"] -.-> C
```
