# Thư viện và nguồn tham khảo

Ngày kiểm local05/12/2026. Đọc [baseline](README.md) và [brief review](TECHNICAL_REVIEW.md). “Có trong package/lock”, “đã cài trên máy Philip”, “đã dùng trong runtime” và “đã kiểm trên máy Bội Anh” là các trạng thái riêng.

## Bộ nền đã sẵn sàng

| Package | Version chốt | Trạng thái | Vai trò / nguồn license |
|---|---|---|---|
| gsap | 3.15.1 | Package/lock tại521d3c2, có node_modules local; chưa có renderer vector mới | Timeline CSS/SVG/Canvas; metadata dẫn [Standard no-charge license](https://gsap.com/standard-license) |
| @gsap/react | 2.1.2 | Package/lock cùng commit, có local | Hook useGSAP/cleanup; metadata dẫn license GSAP, peerReact>=17 vàGSAP^3.12.5 |
| lucide-react | 0.441.0 | Đã có từ baseline, nhiều màn import | Bộ icon chính; metadata package ISC, giữ LICENSE/notice của version sử dụng |

Clone khác chạy tại thư mục `frontend`:

```powershell
npm.cmd ci
npm.cmd ls gsap @gsap/react lucide-react --depth=0
```

Lệnh đầu cài theo lockfile và thay nội dung node_modules, không phải bước read-only. Reviewer chỉ chạy nếu cần môi trường local; nó không tải gallery/artwork, không bật backend hoặc xác nhận UI. Không commit node_modules hoặc chạy npm install latest để làm trôi version. Không apply stash dependency của máy khác.

SVG, CSS, DOM và Canvas2D dùng API browser, chưa cần thêm renderer. GSAP hiện là dependency nền, không chứng minh motion mới đã dùng GSAP hoặc đã đạt performance.

## Ứng viên chưa nhận vào project

| Nguồn | Trạng thái / cách dùng dự kiến |
|---|---|
| [React Bits](https://github.com/DavidHDev/react-bits) / [cách lấy source](https://www.reactbits.dev/get-started/installation) | Chưa có source trong repo. Chọn từng component JS+CSS; không `npm install react-bits` như một package chung |
| [SpotlightCard](https://github.com/DavidHDev/react-bits/tree/main/src/content/Components/SpotlightCard) | Tham khảo ánh sáng; đã đọc source upstream CSS/JS và SVG noise trong nghiên cứu, chưa có bản vendored/pinned hoặc browser QA. Không suy cả React Bits đều CSS hoặc không dùng GPU |
| [Heroicons](https://github.com/tailwindlabs/heroicons) | Chưa cài. SVG/React, upstream MIT; chỉ xét nếu quyết định đổi bộ icon thống nhất, không trộn mặc định với Lucide |
| [Pokémon Cards CSS](https://github.com/simeydotme/pokemon-cards-css) | Nguồn học glare/gradient, không phải dependency đã chọn. Demo có Svelte, raster/foil/mask; repoGPL-3.0, không copy như snippet permissive |
| [Glisse](https://github.com/0kzh/glisse) | Nguồn optical glass, chưa chọn/cài hoặc kiểm renderer/browser. Không mặc định chuyển controls sang Liquid Glass |

React Bits [LICENSE upstream](https://github.com/DavidHDev/react-bits/blob/main/LICENSE.md) đã đọc trong nghiên cứu là MIT+Commons Clause, không ghi MIT thuần. Khi nhận source cần chốt revision và lưu license/notice đúng revision. Với mọi nguồn khác cũng kiểm artifact cụ thể trước tích hợp; đây là ghi nhận nguồn, không phải kết luận pháp lý chung.

## Nguồn đặt ở khâu ý tưởng

| Website | Khâu sử dụng / giới hạn |
|---|---|
| [Inspora](https://www.inspora.design/websites) | Hình thức/editorial/illustration, lọc cream/brown/beige; chưa xác nhận source tải về |
| [Oversight](https://www.madebyoversight.com/) | Bố cục/typography hero; template Framer/Webflow không tự thành React component |
| [Devault](https://devault.design/) | UI/flow, reference PNG và import Figma; không coi PNG là runtime mới |
| [Scrolltide](https://www.scrolltide.co/faq) | Ứng viên prompt/raw source theo FAQ; kiểm đúng mẫu, renderer/dependencies/license và quyền truy cập. Chưa mua/tải template |
| [SiteReel](https://sitereel.ai/) | Tham khảo prompt, nội dung truy cập được hạn chế; chưa xác minh source/license cụ thể |
| [Manus](https://manus.im/) | Công cụ tạo code để thử độc lập nếu được giao; không phải thư viện cần cài hoặc lý do đổi stack |
| [Design Spells](https://designspells.com/) | Tương tác/transition/skeuomorphic; chưa thấy source tái sử dụng ở ví dụ đã kiểm |
| [Contra](https://contra.com/digital-products/website-template) | Tìm sản phẩm cụ thể; định dạng/license/chi phí tùy người bán |
| [Mobbin](https://mobbin.com/) | Screens/flows cho upload, form, duyệt/export và states; screenshot/copyFigma không phải component code |
| [Hero Patterns](https://heropatterns.com/) / [Haikei](https://haikei.app/) | Ứng viên SVG pattern/path phụ; chưa chọn asset cho project, cần kiểm output/license đúng asset |
| Tên user ghi “on.” | Chưa có URL xác định, tạm không dùng làm căn cứ kỹ thuật |

Nguồn web được phân loại từ nội dung công khai đã đọc trong nghiên cứu; chưa đăng nhập kho trả phí, mua hoặc audit mọi demo. Thông tin upstream có thể đổi, nên recheck khi quyết định nhận source. Không yêu cầu reviewer có tài khoản trả phí để bắt đầu.

## Tiêu chí nhận thêm thư viện

Reviewer phải chỉ rõ nhu cầu chưa đáp ứng bằng bộ nền, component cụ thể, nguồn/revision, định dạng render, dependencies, khả năng chỉnh palette/geometry, vòng đời, reduced motion và công tích hợp. Nêu chi phí/license/notice cùng đường quay lại; không cài hoặc mua trong lượt review.

Trước gallery chỉ thu thập reference có chú giải; không tải cả kho vào repo. Khi triển khai được giao sau này, source đã chọn mới vào component dùng chung và SVG tĩnh vào assets, cùng attribution. Không dùng screenshot website hoặc auto-trace ảnh render phức tạp để thay cho thiết kế hình học có cấu trúc.
