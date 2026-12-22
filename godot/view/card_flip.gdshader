shader_type canvas_item;
render_mode unshaded;

uniform float y_angle = 0.0;
uniform vec2 rect_size = vec2(96.0, 117.0);
uniform float perspective = 0.0036;

void vertex() {
	vec2 center = rect_size * 0.5;
	vec2 point = VERTEX - center;
	float rotated_x = point.x * cos(y_angle);
	float depth = point.x * sin(y_angle);
	float scale = 1.0 / max(0.42, 1.0 + depth * perspective);
	VERTEX = center + vec2(rotated_x, point.y) * scale;
}
